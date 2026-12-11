import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildSpans,
    collapseRepeats,
    spanName,
    filterSpans,
    relatedOf,
    shortSql,
    type Span,
    type SpanRecord
} from './spans.ts';

const record: SpanRecord = {
    started_at: 1000,
    timeline: [
        { label: 'Bootstrap', start: 0, ms: 40 },
        { label: 'Routing', start: 40, ms: 10 },
        { label: 'Middleware and controller', start: 50, ms: 300 }
    ],
    payloads: [
        {
            type: 'queries',
            at: 1000000 + 120,
            src: { file: '/app/Foo.php', line: 9 },
            body: { query: { sql: 'select 1', pattern: 'select ?', time: 20 } }
        },
        { type: 'queries', at: 1000000 + 160, body: { query: { sql: 'select 2', pattern: 'select ?', time: 120 } } },
        { type: 'queries', at: 1000000 + 170, body: { transaction: 'begin' } },
        {
            type: 'http',
            at: 1000000 + 300,
            body: { method: 'POST', url: 'https://x.test/a', status: 502, duration: 0.06 }
        },
        { type: 'cache', at: 1000000 + 100, body: { op: 'missed', key: 'cart:1' } },
        {
            type: 'lens_screen',
            at: 1000000 + 400,
            body: {
                id: 'events',
                blocks: [
                    {
                        kind: 'table',
                        columns: ['Event'],
                        rows: [
                            { cells: ['OrderCreated', '2 listeners'], at: 200 },
                            { cells: ['Old'], duration: 5 }
                        ]
                    }
                ]
            }
        }
    ]
};

test('spans are placed on the timeline origin and sorted by start', () => {
    const spans = buildSpans(record, 100);
    assert.deepEqual(
        spans.map((s) => s.kind),
        ['event', 'query', 'query', 'cache', 'event', 'http']
    );
    const first = spans.find((s) => s.label === 'select 1')!;
    assert.equal(first.t, 120 + 40 - 20);
    assert.equal(first.d, 20);
    assert.equal(first.phase, 'Middleware and controller');
    assert.equal(first.source, 'Foo.php:9');
});

test('http duration is read as seconds, slow queries warn and transactions are skipped', () => {
    const spans = buildSpans(record, 100);
    const http = spans.find((s) => s.kind === 'http')!;
    assert.equal(http.d, 60);
    assert.equal(http.status, 'err');
    assert.equal(spans.find((s) => s.label === 'select 2')!.status, 'warn');
    assert.equal(spans.filter((s) => s.kind === 'query').length, 2);
});

test('a payload offset from the package wins over the wall clock', () => {
    const spans = buildSpans(
        {
            started_at: 1000,
            timeline: [],
            payloads: [{ type: 'queries', at: 9999999, t: 30, body: { query: { sql: 'select 1', time: 5 } } }]
        },
        100
    );
    assert.equal(spans[0].t, 25);
});

test('event rows use their origin offset and fall back for older records', () => {
    const events = buildSpans(record, 100).filter((s) => s.kind === 'event');
    assert.equal(events[1].t, 200);
    assert.equal(events[0].t, 40 + 5);
});

test('related finds repeated shapes and neighbours; filters match kind and text', () => {
    const spans = buildSpans(record, 100);
    const q = spans.find((s) => s.label === 'select 1')!;
    const related = relatedOf(q, spans);
    assert.match(related[0].label, /^2× same query/);
    assert.equal(related[0].spanId, spans.find((s) => s.label === 'select 2')!.id);
    assert.ok(related.some((r) => r.tab === 'queries'));
    assert.equal(filterSpans(spans, new Set(['http']), '').length, 1);
    assert.equal(filterSpans(spans, new Set(), 'cart').length, 1);
});

test('no record or no started_at gives no spans', () => {
    assert.deepEqual(buildSpans(null, 100), []);
    assert.deepEqual(
        buildSpans({ payloads: record.payloads }, 100),
        buildSpans({ payloads: record.payloads }, 100).filter((s) => s.kind === 'event')
    );
});

test('shortSql keeps the verb, the table and the first filter column', () => {
    assert.equal(
        shortSql('select * from `users` where `users`.`id` = 4 and `deleted_at` is null limit 1'),
        'select users where id'
    );
    assert.equal(
        shortSql(
            'select a.* from orders a inner join items i on i.order_id = a.id inner join users u on u.id = a.user_id'
        ),
        'select orders +2 join'
    );
    assert.equal(shortSql('insert into `login_devices` (`user_id`) values (1)'), 'insert login_devices');
    assert.equal(shortSql('update "sessions" set "payload" = \'x\' where "id" = 1'), 'update sessions');
    assert.equal(shortSql('delete from carts where id = 3'), 'delete carts');
    assert.equal(shortSql('begin'), 'begin');
    assert.equal(shortSql('x'.repeat(200)).length, 64);
});

test('a query span is labelled short but still searchable by its full SQL', () => {
    const spans = buildSpans(
        {
            started_at: 1,
            payloads: [
                {
                    type: 'queries',
                    t: 10,
                    body: {
                        query: {
                            sql: 'select * from users where id = 4',
                            pattern: 'select * from users where id = ?',
                            time: 1
                        }
                    }
                }
            ]
        },
        100
    );
    assert.equal(spans[0].label, 'select users where id');
    assert.equal((spans[0].detail as { sql: string }).sql, 'select * from users where id = 4');
    assert.equal(filterSpans(spans, new Set(), 'id = ?').length, 1);
});

test('a lens_span payload becomes a custom span ending at its t', () => {
    const spans = buildSpans(
        {
            started_at: 1000,
            payloads: [
                {
                    type: 'lens_span',
                    t: 90,
                    src: { file: '/app/Import.php', line: 4 },
                    body: { label: 'Import CSV', duration: 30 }
                }
            ]
        },
        100
    );
    assert.equal(spans.length, 1);
    assert.equal(spans[0].kind, 'custom');
    assert.equal(spans[0].label, 'Import CSV');
    assert.equal(spans[0].t, 60);
    assert.equal(spans[0].d, 30);
    assert.equal(spans[0].source, 'Import.php:4');
    assert.ok(relatedOf(spans[0], spans).every((r) => r.tab === undefined));
});

test('the same cache read repeated between other spans collapses into one row', () => {
    const span = (id: number, kind: Span['kind'], label: string, t: number): Span => ({
        id,
        kind,
        label,
        t,
        d: 0,
        status: 'ok',
        phase: null,
        source: '',
        group: label,
        detail: {}
    });
    const spans = [
        span(1, 'cache', 'hit permissions', 105),
        span(2, 'event', 'order.placed', 105.2),
        span(3, 'cache', 'hit permissions', 106),
        span(4, 'cache', 'hit permissions', 107),
        span(5, 'cache', 'set token', 124)
    ];

    const items = collapseRepeats(spans, 1, 6);
    assert.deepEqual(
        items.map((item) => (Array.isArray(item) ? item.map((s) => s.id) : item.id)),
        [[1, 3, 4], 2, 5]
    );

    const opened = collapseRepeats(spans, 1, 6, new Set([1]));
    assert.deepEqual(
        opened.map((item) => (Array.isArray(item) ? item.map((s) => s.id) : item.id)),
        [1, 2, 3, 4, 5]
    );
});

test('timeline names keep only what tells spans apart', () => {
    const base = { id: 0, t: 0, d: 0, status: 'ok' as const, phase: null, source: '', group: '', detail: {} };
    assert.deepEqual(spanName({ ...base, kind: 'query', label: 'select organizations where user_id +1 join' }), {
        verb: 'select',
        name: 'organizations'
    });
    assert.deepEqual(spanName({ ...base, kind: 'event', label: 'Illuminate\\Auth\\Access\\Events\\GateEvaluated' }), {
        verb: '',
        name: 'GateEvaluated'
    });
    assert.deepEqual(
        spanName({
            ...base,
            kind: 'cache',
            label: 'hit user::1::organization-1::permissions',
            detail: { op: 'hit', key: 'user::1::organization-1::permissions' }
        }),
        { verb: 'hit', name: 'user::1::…:permissions' }
    );
    assert.deepEqual(
        spanName({
            ...base,
            kind: 'http',
            label: 'GET https://api.test/v1',
            detail: { method: 'GET', url: 'https://api.test/v1' }
        }),
        { verb: 'GET', name: 'api.test/v1' }
    );
});
