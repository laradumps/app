import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectInitials, railShortcutIndex } from './projectRail.ts';

const press = (code: string, extra = {}, altGraph = false) => ({
    altKey: true,
    shiftKey: false,
    code,
    getModifierState: (key: string) => altGraph && key === 'AltGraph',
    ...extra
});

test('initials come from the first two words, or the first two letters', () => {
    assert.equal(projectInitials('loja-api'), 'LA');
    assert.equal(projectInitials('inertia_target.old'), 'IT');
    assert.equal(projectInitials('loja'), 'LO');
    assert.equal(projectInitials('x'), 'X');
    assert.equal(projectInitials(''), '?');
});

test('the shortcut needs both modifiers and leaves AltGr typing alone', () => {
    assert.equal(railShortcutIndex(press('Digit1'), true), 0);
    assert.equal(railShortcutIndex(press('Digit9'), true), 8);
    assert.equal(railShortcutIndex(press('Digit0'), true), -1);
    assert.equal(railShortcutIndex(press('Digit1'), false), -1);
    assert.equal(railShortcutIndex(press('Digit1', { altKey: false }), true), -1);
    assert.equal(railShortcutIndex(press('Digit1', {}, true), true), -1);
});
