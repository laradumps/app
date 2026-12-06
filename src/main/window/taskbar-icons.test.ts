import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONS, paintIcon, SIZE } from './taskbar-icons.ts';

const at = (buffer: Buffer, x: number, y: number) => [...buffer.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)];

test('taskbar icons paint BGRA pixels inside their shape only', () => {
    const pause = paintIcon(ICONS.pause);
    assert.equal(pause.length, SIZE * SIZE * 4);
    assert.deepEqual(at(pause, 5, 8), [255, 255, 255, 255]);
    assert.deepEqual(at(pause, 8, 8), [0, 0, 0, 0]);
    const dot = paintIcon(ICONS.dot);
    assert.deepEqual(at(dot, 8, 8), [28, 43, 196, 255]);
    assert.deepEqual(at(dot, 0, 0), [0, 0, 0, 0]);
    assert.deepEqual(at(paintIcon(ICONS.clear), 7, 7), [255, 255, 255, 255]);
});
