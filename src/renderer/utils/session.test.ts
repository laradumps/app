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

test('a dump that uses the date marker as a key does not break the restore', () => {
    const session = { dump: { '\u0000date': { toString: 1, valueOf: 1 } } };
    assert.deepEqual(unpack(pack(session)), session);
});
