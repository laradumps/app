import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beautifyShortcut, toElectronFormat } from './shortcut.ts';

test('macOS labels follow the HIG order with no plus signs', () => {
    assert.equal(beautifyShortcut('CommandOrControl+Shift+X', 'darwin'), '⇧⌘X');
    assert.equal(beautifyShortcut('Alt+Shift+K', 'darwin'), '⌥⇧K');
    assert.equal(beautifyShortcut('⌘+l', 'darwin'), '⌘L');
});

test('other platforms keep Ctrl+ labels', () => {
    assert.equal(beautifyShortcut('CommandOrControl+Shift+K', 'win32'), 'Ctrl+Shift+K');
});

test('labels round-trip to accelerators', () => {
    assert.equal(toElectronFormat('⇧⌘X'), 'Shift+CommandOrControl+X');
    assert.equal(toElectronFormat('⌘+⇧+X'), 'CommandOrControl+Shift+X');
    assert.equal(toElectronFormat('Ctrl+Shift+K'), 'Ctrl+Shift+K');
});
