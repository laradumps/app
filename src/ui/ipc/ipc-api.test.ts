import assert from 'node:assert/strict';
import test from 'node:test';
import { createIpcApi, type RawIpc } from './ipc-api.ts';

function fakeRaw() {
    const channels = new Map<string, (event: unknown, ...args: unknown[]) => void>();
    const raw: RawIpc = {
        send() {},
        invoke() {
            return Promise.resolve(undefined);
        },
        listen(channel, dispatcher) {
            channels.set(channel, dispatcher);
        },
        unlisten(channel) {
            channels.delete(channel);
        }
    };
    return {
        raw,
        emit(channel: string, ...args: unknown[]) {
            channels.get(channel)?.({}, ...args);
        },
        listening: () => [...channels.keys()]
    };
}

test('off removes the listener that on registered', () => {
    const bus = fakeRaw();
    const ipc = createIpcApi(bus.raw);
    const seen: unknown[] = [];
    const listener = (_event: unknown, value: unknown) => seen.push(value);

    ipc.on('platform.reply', listener);
    bus.emit('platform.reply', 'darwin');
    ipc.off('platform.reply', listener);
    bus.emit('platform.reply', 'win32');

    assert.deepEqual(seen, ['darwin']);
    assert.deepEqual(bus.listening(), []);
});

test('once fires one time and a second listener stays', () => {
    const bus = fakeRaw();
    const ipc = createIpcApi(bus.raw);
    const onceSeen: unknown[] = [];
    const stayed: unknown[] = [];

    ipc.once('dump', (_event, value) => onceSeen.push(value));
    ipc.on('dump', (_event, value) => stayed.push(value));
    bus.emit('dump', 1);
    bus.emit('dump', 2);

    assert.deepEqual(onceSeen, [1]);
    assert.deepEqual(stayed, [1, 2]);
});

test('the dispatcher sees a plain event', () => {
    const bus = fakeRaw();
    const ipc = createIpcApi(bus.raw);
    const seen: unknown[] = [];
    ipc.on('dump', (event) => seen.push(event));
    bus.emit('dump');
    assert.deepEqual(seen, [{}]);
});

test('same listener registered with once on two channels fires on each', () => {
    const bus = fakeRaw();
    const ipc = createIpcApi(bus.raw);
    const seen: unknown[] = [];
    const listener = (_event: unknown, value: unknown) => seen.push(value);

    ipc.once('a', listener);
    ipc.once('b', listener);
    bus.emit('a', 1);
    bus.emit('b', 2);
    bus.emit('a', 3);

    assert.deepEqual(seen, [1, 2]);
    assert.deepEqual(bus.listening(), []);
});

test('off with the original listener removes a pending once', () => {
    const bus = fakeRaw();
    const ipc = createIpcApi(bus.raw);
    const seen: unknown[] = [];
    const listener = (_event: unknown, value: unknown) => seen.push(value);

    ipc.once('a', listener);
    ipc.off('a', listener);
    bus.emit('a', 1);

    assert.deepEqual(seen, []);
    assert.deepEqual(bus.listening(), []);
});
