import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contractEvents, frameToInternal, isFrame } from './contract.ts';
import { toInternal } from './contract-map.ts';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./contract/fixtures/${name}.json`, import.meta.url), 'utf8'));

test('contract v5: a dump becomes the v4 message the renderer reads', () => {
    const { messages, errors } = frameToInternal(fixture('frame-dump'));

    assert.deepEqual(errors, []);
    assert.equal(messages.length, 1);
    const [dump] = messages;
    assert.equal(dump.type, 'dump');
    assert.equal(dump.request_id, '65f1a0c2b3d4e');
    assert.equal(dump.color, 'red');
    assert.deepEqual(dump.with_label, { label: 'order' });
    assert.equal(dump.dump.variable_name, '$order');
    assert.deepEqual(dump.to_screen, { screen_name: 'home', raise_in: 0, new_window: false });
    assert.deepEqual(dump.ide_handle, {
        workdir: '/var/www/html',
        project_path: '/Users/ana/shop',
        real_path: 'app/Http/Controllers/OrderController.php',
        class_name: 'OrderController.php',
        line: '42',
        separator: '/',
        wsl_config: ''
    });
    assert.equal(dump.application_path, '/Users/ana/shop');
    assert.equal(dump.sent_at, 1732370000.123);
});

test('contract v5: observers keep their screen, job and snippet; a patch becomes v4 updates', () => {
    const { messages, errors } = frameToInternal(fixture('frame-observers'));

    assert.deepEqual(errors, []);
    assert.deepEqual(
        messages.map((m) => m.type),
        ['log_application', 'dump', 'color', 'label']
    );
    assert.equal(messages[0].to_screen.screen_name, 'logs');
    assert.deepEqual(messages[1].related_job, { job_id: '65f1a0c2b3d4f', display_name: '' });
    assert.equal(messages[1].code_snippet.length, 1);
    assert.equal(messages[2].id, '6f1c2b9a-6d3e-4a51-9b1c-2a4f0e1d7c11');
    assert.deepEqual(messages[2].color, { color: 'green' });
    assert.deepEqual(messages[3].with_label, { label: 'paid' });
});

test('contract v5: a patch names its project, so it finds a dump of a project that is not on screen', () => {
    const { messages } = frameToInternal({
        v: 5,
        client: 'laradumps-js',
        project: { path: '/w/shop' },
        items: [{ id: 'a:all', type: 'patch', body: { ref: 'a', set: { label: 'x', color: 'red', screen: 'orders' } } }]
    });

    assert.deepEqual(
        messages.map((m) => [m.type, m.id, m.application_path]),
        [
            ['color', 'a', '/w/shop'],
            ['label', 'a', '/w/shop'],
            ['screen', 'a', '/w/shop']
        ]
    );
});

test('contract v5: invalid items are reported by index, valid ones still go through', () => {
    const { messages, errors } = frameToInternal(fixture('frame-invalid'));

    assert.deepEqual(
        messages.map((m) => m.id),
        ['ok-1']
    );
    assert.deepEqual(
        errors.map((e) => [e.index, e.path]),
        [
            [1, 'id'],
            [2, 'type'],
            [3, 'src.line']
        ]
    );
});

test('contract v5: a frame with another version is refused whole', () => {
    const { messages, errors } = frameToInternal({ v: 4, client: 'x', items: [] });
    assert.equal(messages.length, 0);
    assert.equal(errors[0].index, -1);
    assert.equal(isFrame({ v: 5 }), true);
    assert.equal(isFrame([{ type: 'dump' }]), false);
});

test('contract v5: trace, job and ctx sent once on the frame reach every item; an item value wins', () => {
    const { messages } = frameToInternal({
        v: 5,
        client: 'laradumps-core',
        trace: 'req-1',
        job: { job_id: 'job-1', display_name: 'App\\Jobs\\ShipOrder' },
        ctx: { user: 7 },
        items: [
            { id: 'a', type: 'dump', body: {} },
            { id: 'b', type: 'dump', trace: 'req-2', body: {} }
        ]
    });

    assert.deepEqual(
        messages.map((m) => [m.request_id, m.related_job.job_id, m.extra.context]),
        [
            ['req-1', 'job-1', { user: 7 }],
            ['req-2', 'job-1', { user: 7 }]
        ]
    );
});

test('contract v5: retired cache, schedule, gate, command and livewire items are dropped without errors', () => {
    const frame = fixture('frame-dump');
    const [item] = frame.items;
    frame.items = [
        { ...item, id: 'a', type: 'cache', body: { key: 'k' } },
        { ...item, id: 'b', type: 'schedule', body: { command: 'inspire' } },
        { ...item, id: 'c', type: 'gate', body: { ability: 'view' } },
        { ...item, id: 'd', type: 'command', body: { command: 'migrate' } },
        { ...item, id: 'e', type: 'livewire', body: { components: [] } },
        item
    ];
    const { messages, errors } = frameToInternal(frame);

    assert.deepEqual(errors, []);
    assert.deepEqual(messages.map((message) => message.type), ['dump']);
});

test('lens_screen payloads never become dumps, and truncated ones carry the flag', () => {
    const frame = { project: {}, trace: undefined, job: undefined, ctx: undefined } as any;
    assert.deepEqual(toInternal({ id: 'a', type: 'lens_screen', body: {} } as any, frame), []);
    assert.equal(toInternal({ id: 'b', type: 'dump', truncated: true, body: null } as any, frame)[0].truncated, true);
});

test('contract v5: short type names reach the renderer as its v4 types; long names from an earlier beta are refused and reported', () => {
    let outdated = 0;
    contractEvents.addEventListener('outdated', () => outdated++);
    const item = (id: string, type: string, body: object = {}) => ({ id, type, body });
    const { messages, errors } = frameToInternal({
        v: 5,
        client: 'test',
        items: [
            item('a', 'log', { level: 'error' }),
            item('b', 'job'),
            item('c', 'time'),
            item('d', 'check', { kind: 'contains', content: 'x' }),
            item('e', 'check', { kind: 'json' }),
            item('f', 'mail', { kind: 'mailable' }),
            item('g', 'mail'),
            item('h', 'log_application'),
            item('i', 'json_validate')
        ]
    });

    assert.deepEqual(
        messages.map((m) => m.type),
        ['log_application', 'jobs', 'time_track', 'validate', 'json_validate', 'mailable', 'mail']
    );
    assert.deepEqual(messages[0].log_application, { level: 'error' });
    assert.equal(messages[0].to_screen.screen_name, 'logs');
    assert.deepEqual(
        errors.map((e) => [e.index, e.path]),
        [
            [7, 'type'],
            [8, 'type']
        ]
    );
    assert.equal(outdated, 1);
});

test('contract v5: a long label, screen or color is cut instead of losing the dump', () => {
    const { messages, errors } = frameToInternal({
        v: 5,
        client: 'laradumps-core/5',
        items: [
            { id: 'a', type: 'dump', body: { dump: 1 }, ui: { label: 'l'.repeat(900), screen: 's'.repeat(200) } },
            { id: 'b', type: 'patch', body: { ref: 'a', set: { label: 'p'.repeat(900) } } }
        ]
    });

    assert.deepEqual(errors, []);
    assert.equal(messages[0].with_label.label.length, 400);
    assert.equal(messages[0].to_screen.screen_name.length, 120);
    assert.equal(messages[1].with_label.label.length, 400);
});
