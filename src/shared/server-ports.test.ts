import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePorts, serverAddress, serverPorts } from './server-ports.ts';

test('reads a list typed with commas or spaces, without repeats', () => {
    assert.deepEqual(parsePorts('9191', 3002), [9191]);
    assert.deepEqual(parsePorts(' 9292, 9191  9292;9393 ', 3002), [9292, 9191, 9393]);
});

test('refuses the whole list when one item is not a usable port', () => {
    for (const text of ['', ' , ', '80', '70000', '91.5', 'abc', '9191, x', '9191, 3002', '-9191']) {
        assert.equal(parsePorts(text, 3002), null, text);
    }
    assert.equal(parsePorts(Array.from({ length: 11 }, (_, i) => 9000 + i).join(), 3002), null);
});

test('a damaged saved value never leaves the app without a port', () => {
    assert.deepEqual(serverPorts(undefined), [9191]);
    assert.deepEqual(serverPorts('9292'), [9191]);
    assert.deepEqual(serverPorts([]), [9191]);
    assert.deepEqual(serverPorts(['9292', 80, null]), [9191]);
    assert.deepEqual(serverPorts([9292, 80, 9191, 9292]), [9292, 9191]);
    assert.equal(serverAddress([9191, 9292]), '127.0.0.1:9191, 9292');
});
