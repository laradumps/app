import assert from 'node:assert/strict';
import test from 'node:test';
import { useScreenMotion } from './useScreenMotion.ts';

const globals = globalThis as any;
let k = '2';
globals.document = { documentElement: {} };
globals.getComputedStyle = () => ({ getPropertyValue: () => k });

const rect = { left: 0, top: 0 };
const screen = () => {
    const durations: number[] = [];
    return {
        durations,
        style: {},
        dataset: {} as Record<string, string>,
        parentElement: { getBoundingClientRect: () => rect, clientWidth: 10, clientHeight: 10, scrollTop: 0 },
        offsetParent: { getBoundingClientRect: () => rect },
        getAttribute: () => null,
        removeAttribute() {},
        animate(_: unknown, options: { duration: number }) {
            durations.push(options.duration);
            return { cancel() {} };
        }
    };
};

test('a new leaving screen ends the previous one', async () => {
    k = '2';
    const { onLeave } = useScreenMotion();
    const [first, second] = [screen(), screen()];
    const ended: string[] = [];

    onLeave(first as any, () => ended.push('first'));
    await Promise.resolve();
    onLeave(second as any, () => ended.push('second'));
    await Promise.resolve();

    assert.deepEqual(ended, ['first']);
    assert.equal('ldLeaving' in first.dataset, false);
    assert.equal('ldLeaving' in second.dataset, true);
    assert.deepEqual(second.durations, [120]);
});

test('reduced motion swaps screens at once', () => {
    k = '0';
    const { onLeave, onEnter } = useScreenMotion();
    const el = screen();
    let ended = 0;

    onLeave(el as any, () => ended++);
    onEnter(el as any, () => ended++);

    assert.equal(ended, 2);
    assert.deepEqual(el.durations, []);
});
