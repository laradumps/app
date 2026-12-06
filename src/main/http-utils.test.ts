import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLimit } from './http-utils.ts';

test('applyLimit keeps the last N items and defaults to 10', () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    assert.deepEqual(applyLimit(items), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual(applyLimit(items, { mcp_limit_payload_objects: 2 }), [10, 11]);
    assert.deepEqual(applyLimit(null), []);
});
