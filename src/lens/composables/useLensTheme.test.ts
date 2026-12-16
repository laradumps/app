import assert from 'node:assert/strict';
import test from 'node:test';
import { THEME_KEY } from '../settings.ts';
import { computeThemeState, nextToggledThemeMode, persistThemeMode } from './useLensTheme.ts';

test('computeThemeState resolves palette and scheme for system and explicit modes', () => {
    const systemDark = computeThemeState('system', true);
    assert.equal(systemDark.scheme, 'dark');

    const systemLight = computeThemeState('system', false);
    assert.equal(systemLight.scheme, 'light');

    const explicitLight = computeThemeState('light', true);
    assert.equal(explicitLight.scheme, 'light');
});

test('nextToggledThemeMode flips dark and light schemes', () => {
    assert.equal(nextToggledThemeMode('dark'), 'light');
    assert.equal(nextToggledThemeMode('light'), 'dark');
});

test('persistThemeMode removes key on system and writes explicit mode otherwise', () => {
    const store = new Map<string, string>();
    const storage = {
        setItem: (k: string, v: string) => {
            store.set(k, v);
        },
        removeItem: (k: string) => {
            store.delete(k);
        }
    };

    persistThemeMode(storage, 'dark');
    assert.equal(store.get(THEME_KEY), 'dark');

    persistThemeMode(storage, 'system');
    assert.equal(store.has(THEME_KEY), false);
});
