import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEntry } from './log-parser.ts';

test('Laravel entries carry the channel from the header', async () => {
    const entry = await parseEntry(['[2024-01-15 10:30:45] local.WARNING: Stock low  '], 1, '/tmp');
    assert.equal(entry.channel, 'local');
    assert.equal(entry.level, 'warning');
});

test('generic entries parse without a channel', async () => {
    const entry = await parseEntry(['2024-01-15 10:30:45,120 ERROR worker crashed'], 2, '/tmp');
    assert.equal(entry.channel, undefined);
    assert.equal(entry.level, 'error');
});
