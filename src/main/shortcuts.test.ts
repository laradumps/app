import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Shortcuts } from '../shared/settings/types';
import { applyShortcutUpdate, buildShortcutList } from './shortcuts.ts';

const sampleShortcuts = (): Shortcuts => ({
    always_on_top: {
        originalValue: '⌥⇧T',
        keys: 'Alt+Shift+T',
        label: 'settings.shortcut.alwaysOnTop'
    },
    clear_all: {
        originalValue: '⌥⇧K',
        keys: 'Alt+Shift+K',
        label: 'settings.shortcut.clear'
    },
    clear_screen: {
        originalValue: '⌘L',
        keys: 'CommandOrControl+L',
        label: 'settings.shortcut.clearScreen'
    },
    global_search: {
        originalValue: '⌘K',
        keys: 'CommandOrControl+K',
        label: 'settings.shortcut.globalSearch'
    }
});

test('buildShortcutList formats shortcuts with ds_shortcut_ prefix for renderer', () => {
    const list = buildShortcutList(sampleShortcuts());

    assert.deepEqual(list, [
        { shortcut: 'ds_shortcut_always_on_top', keys: 'Alt+Shift+T' },
        { shortcut: 'ds_shortcut_clear_all', keys: 'Alt+Shift+K' },
        { shortcut: 'ds_shortcut_clear_screen', keys: 'CommandOrControl+L' },
        { shortcut: 'ds_shortcut_global_search', keys: 'CommandOrControl+K' }
    ]);
});

test('applyShortcutUpdate updates a shortcut matched by label without mutating input', () => {
    const initial = sampleShortcuts();
    const { updated, changed } = applyShortcutUpdate(initial, {
        label: 'settings.shortcut.clear',
        originalValue: '⌘⇧K',
        keys: 'CommandOrControl+Shift+K'
    });

    assert.equal(changed, true);
    assert.deepEqual(updated.clear_all, {
        label: 'settings.shortcut.clear',
        originalValue: '⌘⇧K',
        keys: 'CommandOrControl+Shift+K'
    });
    assert.equal(initial.clear_all.keys, 'Alt+Shift+K');
});

test('applyShortcutUpdate matches by explicit key or ds_shortcut_ prefix', () => {
    const initial = sampleShortcuts();

    const byKey = applyShortcutUpdate(initial, {
        key: 'global_search',
        originalValue: '⌘P',
        keys: 'CommandOrControl+P'
    });
    assert.equal(byKey.changed, true);
    assert.equal(byKey.updated.global_search.keys, 'CommandOrControl+P');
    assert.equal(byKey.updated.global_search.label, 'settings.shortcut.globalSearch');

    const byPrefixed = applyShortcutUpdate(initial, {
        shortcut: 'ds_shortcut_always_on_top',
        keys: 'CommandOrControl+Shift+T'
    });
    assert.equal(byPrefixed.changed, true);
    assert.equal(byPrefixed.updated.always_on_top.keys, 'CommandOrControl+Shift+T');
    assert.equal(byPrefixed.updated.always_on_top.originalValue, 'CommandOrControl+Shift+T');
});

test('applyShortcutUpdate ignores unknown or empty payloads', () => {
    const initial = sampleShortcuts();

    assert.deepEqual(applyShortcutUpdate(initial, { label: 'unknown.label', keys: 'Ctrl+X' }), {
        updated: initial,
        changed: false
    });
    assert.deepEqual(applyShortcutUpdate(initial, { label: 'settings.shortcut.clear', keys: '' }), {
        updated: initial,
        changed: false
    });

    assert.deepEqual(applyShortcutUpdate(initial, { key: 'constructor', keys: 'Ctrl+X' }), {
        updated: initial,
        changed: false
    });
});
