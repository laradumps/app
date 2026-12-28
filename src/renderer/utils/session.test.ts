import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from './session.ts';

test('dates stay dates, and text that looks like a date stays text', () => {
    const session = {
        at: new Date('2026-12-28T10:00:00Z'),
        dumps: [{ value: '2026-12-28T10:00:00.000Z', repeat: { last: new Date(0) } }],
        none: null
    };
    assert.deepEqual(unpack(pack(session)), session);
});
