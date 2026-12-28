import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveTo, orderRail, projectInitials, railShortcutIndex } from './projectRail.ts';

const press = (code: string, held = {}) => ({
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    code,
    ...held
});

test('initials come from the first two words, or the first two letters', () => {
    assert.equal(projectInitials('loja-api'), 'LA');
    assert.equal(projectInitials('inertia_target.old'), 'IT');
    assert.equal(projectInitials('loja'), 'LO');
    assert.equal(projectInitials('x'), 'X');
    assert.equal(projectInitials(''), '?');
});

test('Control and a digit on the Mac, Alt and a digit elsewhere', () => {
    assert.equal(railShortcutIndex(press('Digit1', { ctrlKey: true }), true), 0);
    assert.equal(railShortcutIndex(press('Digit9', { altKey: true }), false), 8);
    assert.equal(railShortcutIndex(press('Digit0', { ctrlKey: true }), true), -1);
    assert.equal(railShortcutIndex(press('Digit1', { altKey: true }), true), -1);
    assert.equal(railShortcutIndex(press('Digit1', { ctrlKey: true }), false), -1);
});

test('tab shortcuts, AltGr typing and longer combinations stay out of it', () => {
    assert.equal(railShortcutIndex(press('Digit1', { metaKey: true }), true), -1);
    assert.equal(railShortcutIndex(press('Digit1', { ctrlKey: true, altKey: true }), false), -1);
    assert.equal(railShortcutIndex(press('Digit1', { ctrlKey: true, shiftKey: true }), true), -1);
    assert.equal(railShortcutIndex(press('Digit1', { ctrlKey: true, metaKey: true }), true), -1);
});

test('the rail follows the saved order, and new projects go to the end as they came', () => {
    assert.deepEqual(orderRail(['/w/a', '/w/b', '/w/c', '/w/d'], ['c', 'gone', 'a']), ['/w/c', '/w/a', '/w/b', '/w/d']);
    assert.deepEqual(orderRail(['/w/b', '/w/a'], []), ['/w/b', '/w/a']);
});

test('moving a project keeps the others in place and never leaves the list', () => {
    assert.deepEqual(moveTo(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
    assert.deepEqual(moveTo(['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c']);
    assert.deepEqual(moveTo(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
    assert.deepEqual(moveTo(['a', 'b', 'c'], 'a', 9), ['b', 'c', 'a']);
});
