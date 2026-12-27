import assert from 'node:assert/strict';
import test from 'node:test';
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
