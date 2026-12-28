import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickerBox } from './picker-box.ts';

const inside = (button: { left: number; right: number }, area: { left: number; right: number }) => {
    const box = pickerBox({ ...button, bottom: 40 }, { ...area, bottom: 600 });
    const left = button.left + box.left;
    assert.ok(left >= area.left, `left ${left} is cut at ${area.left}`);
    assert.ok(left + box.width <= area.right, `right ${left + box.width} is cut at ${area.right}`);
    return { ...box, left };
};

test('the picker stays inside the right pane of a split', () => {
    assert.equal(inside({ left: 408, right: 553 }, { left: 400, right: 900 }).left, 408);
    assert.equal(inside({ left: 608, right: 753 }, { left: 600, right: 900 }).width, 288);
});

test('it hangs from the right edge of the button when there is room, and never leaves the area', () => {
    assert.equal(inside({ left: 700, right: 900 }, { left: 0, right: 1200 }).left, 420);
    assert.equal(inside({ left: 380, right: 500 }, { left: 0, right: 700 }).left, 214);
});

test('the room is what is left below the button', () => {
    assert.equal(pickerBox({ left: 0, right: 100, bottom: 40 }, { left: 0, right: 900, bottom: 300 }).room, 248);
});
