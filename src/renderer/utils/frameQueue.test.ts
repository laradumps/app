import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFrameQueue } from './frameQueue.ts';

const messages: Array<() => void> = [];

class FakeChannel {
    port1: { onmessage: null | (() => void) } = { onmessage: null };
    port2 = { postMessage: () => messages.push(() => this.port1.onmessage?.()) };
}

const setup = (hidden: boolean) => {
    const frames: Array<() => void> = [];
    messages.length = 0;
    Object.assign(globalThis, {
        document: { hidden },
        requestAnimationFrame: (callback: () => void) => frames.push(callback),
        cancelAnimationFrame: () => {},
        MessageChannel: FakeChannel
    });
    return frames;
};

test('visible: calls wait for one frame and run in order', () => {
    const frames = setup(false);
    const seen: number[] = [];
    const { wrap } = createFrameQueue();
    const handler = wrap((value: number) => seen.push(value));

    handler(1);
    handler(2);
    handler(3);

    assert.deepEqual(seen, []);
    assert.equal(frames.length, 1);
    frames[0]();
    assert.deepEqual(seen, [1, 2, 3]);
});

test('hidden: no frames, calls run together on one posted message, in order', () => {
    const frames = setup(false);
    const seen: number[] = [];
    const { wrap } = createFrameQueue();
    const handler = wrap((value: number) => seen.push(value));

    handler(1);
    (globalThis as any).document.hidden = true;
    handler(2);
    handler(3);

    assert.deepEqual(seen, []);
    assert.equal(messages.length, 1);
    messages[0]();
    assert.deepEqual(seen, [1, 2, 3]);

    handler(4);
    assert.equal(messages.length, 2);
    messages[1]();
    assert.deepEqual(seen, [1, 2, 3, 4]);
});

test('onIdle runs once, after the last flush goes quiet', (t) => {
    const frames = setup(false);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let idle = 0;
    const { wrap, flush } = createFrameQueue(() => idle++, 2000);
    const handler = wrap(() => {});

    handler();
    frames[0]();
    t.mock.timers.tick(1500);
    handler();
    frames[1]();
    t.mock.timers.tick(1500);
    assert.equal(idle, 0);
    t.mock.timers.tick(500);
    assert.equal(idle, 1);
    flush();
    t.mock.timers.tick(5000);
    assert.equal(idle, 1);
});

test('one throwing call does not drop the rest', (t) => {
    const frames = setup(false);
    t.mock.method(console, 'error', () => {});
    const seen: number[] = [];
    const { wrap } = createFrameQueue();
    const handler = wrap((value: number) => {
        if (value === 1) throw new Error('bad dump');
        seen.push(value);
    });

    handler(1);
    handler(2);
    frames[0]();

    assert.deepEqual(seen, [2]);
});
