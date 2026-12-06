import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, diffShapes, keyOf, normalizeSql, runOf, shapesOf, timeMoved, type Baseline, type Run, type Shape } from './compare.ts';

const shape = (sql: string, count: number, ms: number, n_plus_one = false): Shape => ({ sql, count, ms, n_plus_one, file: null, line: null });

const run = (over: Partial<Run> = {}): Run => ({
    record_id: 'r',
    method: 'GET',
    uri: 'orders',
    action: null,
    git: { branch: 'main', commit: 'a'.repeat(40) },
    cold: false,
    status: 200,
    queries: 34,
    n_plus_one: 1,
    duplicates: 0,
    duration_ms: 182,
    query_ms: 121,
    memory: 1,
    timeline: [],
    shapes: [shape('select * from items where order_id = ?', 30, 96, true), shape('select * from orders', 1, 12)],
    ...over
});

const baseline = (over: Partial<Run> = {}): Baseline => ({ key: 'GET /orders', name: 'main', saved_at: 0, ...run(over) });

test('keys a request by method and route pattern, never a job or one without a route', () => {
    assert.equal(keyOf({ kind: 'page', method: 'get', route_uri: 'orders/{order}' }), 'GET /orders/{order}');
    assert.equal(keyOf({ kind: 'page', method: 'GET', route_uri: '/' }), 'GET /');
    assert.equal(keyOf({ kind: 'job', method: 'GET', route_uri: 'orders' }), null);
    assert.equal(keyOf({ kind: 'ajax', method: 'GET', route_uri: null }), null);
});

test('counts a time change only at 20% and 10 ms or more', () => {
    assert.equal(timeMoved(100, 115), false);
    assert.equal(timeMoved(20, 29), false);
    assert.equal(timeMoved(100, 121), true);
    assert.equal(timeMoved(182, 86), true);
});

test('groups payloads by SQL shape and flags an N+1 when values differ', () => {
    const q = (id: string, sql: string, pattern: string, time: number) => ({ id, queries: { query: { sql, pattern, time } }, ide_handle: { real_path: '/app/A.php', line: 3 } }) as any;
    const shapes = shapesOf([
        q('1', 'select * from items where id = 1', 'select * from items where id = ?', 1),
        q('2', 'select * from items where id = 2', 'select * from items where id = ?', 2),
        q('3', 'select 1', 'select 1', 1),
        { id: 't', queries: { transaction: 'begin', query: { pattern: 'begin' } } } as any
    ]);
    assert.deepEqual(
        shapes.map(({ sql, count, ms, n_plus_one, payload }) => [sql, count, ms, n_plus_one, payload]),
        [
            ['select * from items where id = ?', 2, 3, true, '1'],
            ['select ?', 1, 1, false, '3']
        ]
    );
});

test('diffs shapes: added, more, slower, removed, fewer, same, worst first', () => {
    const diffs = diffShapes(
        [shape('a', 30, 96), shape('b', 1, 12), shape('c', 1, 2), shape('d', 1, 3), shape('e', 2, 4)],
        [shape('a', 1, 4), shape('b', 1, 48), shape('c', 1, 2), shape('e', 3, 6), shape('f', 24, 31)],
        true
    );
    assert.deepEqual(
        diffs.map((d) => `${d.sql}:${d.kind}`),
        ['f:added', 'e:more', 'b:slower', 'd:removed', 'a:fewer', 'c:same']
    );
    assert.equal(diffShapes([shape('b', 1, 12)], [shape('b', 1, 48)], false)[0].kind, 'same');
});

test('calls a run better on fewer queries even when the time is cold', () => {
    const cmp = compare(baseline(), run({ cold: true, queries: 5, n_plus_one: 0, duration_ms: 241, shapes: [shape('select * from items where order_id in (?)', 1, 4)] }));
    assert.equal(cmp.verdict, 'better');
    assert.equal(cmp.cold, true);
    assert.equal(cmp.showTime, false);
    assert.equal(cmp.queries, -29);
});

test('calls a run worse on a new N+1 and shows the time once warm and moved', () => {
    const cmp = compare(
        baseline(),
        run({ queries: 58, n_plus_one: 2, duration_ms: 392, shapes: [...run().shapes, shape('select * from customers where id = ?', 24, 31, true)] })
    );
    assert.equal(cmp.verdict, 'worse');
    assert.equal(cmp.showTime, true);
    assert.deepEqual(
        cmp.newNPlusOne.map((d) => d.sql),
        ['select * from customers where id = ?']
    );
});

test('calls an unchanged run the same, with small time noise ignored', () => {
    const cmp = compare(baseline(), run({ duration_ms: 190 }));
    assert.equal(cmp.verdict, 'same');
    assert.equal(cmp.showTime, false);
});

test('treats the keys Eloquent inlines and bound lists as the same shape', () => {
    assert.equal(normalizeSql('select * from `tags` where `tags`.`media_id` in (1, 2, 3)'), 'select * from `tags` where `tags`.`media_id` in (?)');
    assert.equal(normalizeSql("select `t1`.`col2` from `t1` where `a` = 'it''s' limit 10"), 'select `t1`.`col2` from `t1` where `a` = ? limit ?');
    assert.equal(normalizeSql('insert into `t` (`a`) values (?), (?), (?)'), 'insert into `t` (`a`) values (?)');
    assert.equal(normalizeSql('select * from "t" where "a" = $1'), 'select * from "t" where "a" = $1');
});

test('sees a refresh with other inlined keys and queries past the cap as the same run', () => {
    const q = (id: string, sql: string) => ({ id, queries: { query: { sql, pattern: sql, time: 1 } }, ide_handle: { real_path: '/app/A.php', line: 3 } }) as any;
    const record = (over: object) =>
        ({ id: 'r', kind: 'page', method: 'GET', path: '/', route: null, status: 200, duration_ms: 50, started_at: 0, dropped: 0, ...over }) as any;
    const before = runOf(record({ summary: { counts: { queries: 2 }, overflow: { queries: 2 }, overflow_shapes: [{ sql: 'select * from b where id in (?)', count: 2, ms: 1 }] } }), [
        q('1', 'select * from a where id in (1, 2)'),
        q('2', 'select * from b where id in (9)')
    ]);
    const after = runOf(record({ summary: { counts: { queries: 3 }, overflow: { queries: 1 }, overflow_shapes: [{ sql: 'select * from b where id in (?)', count: 1, ms: 1 }] } }), [
        q('1', 'select * from a where id in (7)'),
        q('2', 'select * from b where id in (3, 4)'),
        q('3', 'select * from b where id in (5)')
    ]);
    const cmp = compare({ key: 'GET /', name: 'main', saved_at: 0, ...before }, after);
    assert.deepEqual(
        cmp.shapes.map((d) => `${d.sql}:${d.kind}:${d.after?.count}`),
        ['select * from a where id in (?):same:1', 'select * from b where id in (?):same:3']
    );
    assert.equal(cmp.verdict, 'same');
    assert.equal(cmp.newNPlusOne.length, 0);
});
