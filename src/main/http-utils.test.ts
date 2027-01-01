import assert from 'node:assert/strict';
import test from 'node:test';
import { redact } from '../shared/lens-mcp.ts';
import { applyLimit, slimForMcp } from './http-utils.ts';

test('applyLimit keeps the last N items and defaults to 10', () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    assert.deepEqual(applyLimit(items), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual(applyLimit(items, { mcp_limit_payload_objects: 2 }), [10, 11]);
    assert.deepEqual(applyLimit(null), []);
});

test('MCP reads the path of a trace as file:line, without the code or the vendor frames', () => {
    const code_snippet = [
        { file: '/shop/app/Price.php', line: 16, route: 'Price:total', snippet: { 16: 'ds()->trace();' } },
        { file: '/shop/vendor/laravel/Route.php', line: 276, route: 'Route:run', snippet: [] }
    ];
    const dump = slimForMcp({ type: 'trace', trace: [], application_path: '/shop/', code_snippet });

    assert.deepEqual(dump.trace, ['app/Price.php:16 Price:total']);
    assert.equal('code_snippet' in dump, false);
    assert.equal('trace' in slimForMcp({ level: 'error', message: 'boom', code_snippet }), false);
});

test('MCP reads a dump without the variables of its function', () => {
    const code_snippet = [
        {
            file: '/shop/app/Price.php',
            line: 16,
            route: 'Price:total',
            snippet: { 16: 'ds($total);' },
            vars: { ld: { t: 'a', k: [['total', 1]] } }
        }
    ];
    const dump = slimForMcp({ type: 'dump', dump: { dump: 1 }, application_path: '/shop/', code_snippet });

    assert.equal('trace' in dump, false);
    assert.equal(JSON.stringify(dump).includes('vars'), false);
});

test('MCP reads the context of a log, redacted and without the stack of an exception', () => {
    const exception = {
        t: 'o',
        c: 'RuntimeException',
        id: 4,
        k: [
            ['#message', 'boom'],
            ['#line', 2],
            ['~trace', { t: 'o', c: '', k: [['-/shop/app/Price.php:2', 'in total()']] }]
        ]
    };
    const ld = {
        t: 'a',
        n: 3,
        k: [
            ['order_id', 7],
            ['password', 'hunter2'],
            ['exception', exception]
        ]
    };
    const log = { log_id: 'log_1', level: 'error', message: 'boom', context: [{ ld }, 'uuid'] };
    const { context } = redact(slimForMcp(log)) as any;

    assert.deepEqual(context.ld.k, [
        ['order_id', 7],
        ['password', '[redacted]'],
        ['exception', { ...exception, k: exception.k.slice(0, 2) }]
    ]);
    assert.equal(exception.k.length, 3);
});

test('MCP leaves out the context when a log has none, and the Laravel context of a dump', () => {
    const empty = { ld: { t: 'a', n: 0 } };

    assert.equal('context' in slimForMcp({ log_id: 'log_1', context: [empty, 'uuid'] }), false);
    assert.equal('context' in slimForMcp({ type: 'dump', context: { user: 7 } }), false);
});
