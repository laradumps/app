import assert from 'node:assert/strict';
import test from 'node:test';
import { assertChannel } from './bridge.js';

test('assertChannel allows listed channels and the two dynamic prefixes', () => {
    assert.doesNotThrow(() => assertChannel('send', 'renderer:ready'));
    assert.throws(() => assertChannel('send', 'main:window-control'), /not allowed/);
    assert.doesNotThrow(() => assertChannel('send', 'main:set-traffic-lights-position'));
    assert.doesNotThrow(() => assertChannel('invoke', 'read-file'));
    assert.doesNotThrow(() => assertChannel('receive', 'dump'));
    assert.doesNotThrow(() => assertChannel('send', 'mcp.query.reply:abc'));
    assert.doesNotThrow(() => assertChannel('receive', 'app:local-shortcut-execute::clear_all'));
    assert.throws(() => assertChannel('send', 'mcp.query.reply:'), /not allowed/);
    assert.throws(() => assertChannel('send', 'nope'), /IPC channel not allowed: nope/);
    assert.throws(() => assertChannel('receive', 'renderer:ready'), /not allowed/);
    assert.doesNotThrow(() => assertChannel('sendSync', 'session.keep'));
    assert.throws(() => assertChannel('sendSync', 'renderer:ready'), /not allowed/);
});
