import assert from 'node:assert/strict';
import test from 'node:test';
import {
    hiddenTabsWithCounts,
    HIDEABLE_TAB_LABELS,
    HIDEABLE_TABS,
    observerSavedNotice,
    LENS_OBSERVERS,
    readSettings,
    readThemeMode,
    resolveColorScheme,
    resolvePalette
} from './settings.ts';

test('lists only hidden tabs with positive counts and skips the currently peeked tab', () => {
    const items = hiddenTabsWithCounts(
        ['dumps', 'mail', 'jobs', 'cache'],
        { dumps: 2, mail: 0, jobs: 3, cache: 5 },
        'jobs'
    );

    assert.deepEqual(items, [
        { id: 'dumps', label: 'Dumps', count: 2 },
        { id: 'cache', label: 'Cache', count: 5 }
    ]);
});

test('exposes all fourteen yaml lens.observers keys in Settings order', () => {
    assert.deepEqual(
        LENS_OBSERVERS.map((o) => o.key),
        [
            'queries',
            'livewire',
            'inertia',
            'cache',
            'gate',
            'commands',
            'scheduled_commands',
            'eloquent',
            'events',
            'views',
            'notifications',
            'request',
            'profiler',
            'history'
        ]
    );
});

test('the Profiler tab can be paused and hidden like the recording tabs', () => {
    assert.ok((HIDEABLE_TABS as readonly string[]).includes('profiler'));
    assert.equal(HIDEABLE_TAB_LABELS.profiler, 'Profiler');
});

test('tab icons are on unless the user turned them off', () => {
    const stored = new Map<string, string>();
    Object.assign(globalThis, {
        document: { cookie: '' },
        localStorage: { getItem: (key: string) => stored.get(key) ?? null }
    });

    assert.equal(readSettings().tabIcons, true);
    stored.set('laradumps.lens.settings', JSON.stringify({ tabIcons: false }));
    assert.equal(readSettings().tabIcons, false);
});

test('pill summary is off unless the user turned it on', () => {
    const stored = new Map<string, string>();
    Object.assign(globalThis, {
        document: { cookie: '' },
        localStorage: { getItem: (key: string) => stored.get(key) ?? null }
    });

    assert.equal(readSettings().pillSummary, false);
    stored.set('laradumps.lens.settings', JSON.stringify({ pillSummary: 'yes' }));
    assert.equal(readSettings().pillSummary, false);
    stored.set('laradumps.lens.settings', JSON.stringify({ pillSummary: true }));
    assert.equal(readSettings().pillSummary, true);
});

test('query colors are on unless the user turned them off', () => {
    const stored = new Map<string, string>();
    Object.assign(globalThis, {
        document: { cookie: '' },
        localStorage: { getItem: (key: string) => stored.get(key) ?? null }
    });

    assert.equal(readSettings().queryColors, true);
    stored.set('laradumps.lens.settings', JSON.stringify({ queryColors: 'no' }));
    assert.equal(readSettings().queryColors, true);
    stored.set('laradumps.lens.settings', JSON.stringify({ queryColors: false }));
    assert.equal(readSettings().queryColors, false);
});

test('glass is off by default and clamped to 0-100', () => {
    const stored = new Map<string, string>();
    Object.assign(globalThis, {
        document: { cookie: '' },
        localStorage: { getItem: (key: string) => stored.get(key) ?? null }
    });

    assert.equal(readSettings().glass, 0);
    stored.set('laradumps.lens.settings', JSON.stringify({ glass: 42.4 }));
    assert.equal(readSettings().glass, 42);
    stored.set('laradumps.lens.settings', JSON.stringify({ glass: 300 }));
    assert.equal(readSettings().glass, 100);
    stored.set('laradumps.lens.settings', JSON.stringify({ glass: 'x' }));
    assert.equal(readSettings().glass, 0);
});

test('theme mode maps the old terminal skin to dark and resolves Auto from the OS', () => {
    const stored = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (key: string) => stored.get(key) ?? null } });

    assert.equal(readThemeMode(), 'system');
    stored.set('laradumps.lens.theme', 'terminal');
    assert.equal(readThemeMode(), 'dark');
    stored.set('laradumps.lens.theme', 'warm');
    assert.equal(readThemeMode(), 'warm');
    stored.set('laradumps.lens.theme', 'sixteen');
    assert.equal(readThemeMode(), 'sixteen');
    stored.set('laradumps.lens.theme', 'bogus');
    assert.equal(readThemeMode(), 'system');

    assert.equal(resolvePalette('system', true), 'dark');
    assert.equal(resolvePalette('system', false), 'light');
    assert.equal(resolveColorScheme('warm'), 'light');
    assert.equal(resolveColorScheme('slate'), 'dark');
    assert.equal(resolveColorScheme('sixteen'), 'dark');
});

test('the saved notice tells to reload the page when a plugin is turned on', () => {
    const plugins = [
        { id: 'livewire', label: 'Livewire' },
        { id: 'permissions', label: 'Permissions' }
    ];

    assert.equal(
        observerSavedNotice('permissions', true, plugins),
        'Saved to laradumps.yaml — reload the page to see the Permissions tab.'
    );
    assert.equal(
        observerSavedNotice('livewire', true, plugins),
        'Saved to laradumps.yaml — reload the page to activate Livewire tracking.'
    );
    assert.equal(
        observerSavedNotice('inertia', true, plugins),
        'Saved to laradumps.yaml — reload the page to activate Inertia tracking.'
    );
    assert.equal(
        observerSavedNotice('permissions', false, plugins),
        'Saved to laradumps.yaml — takes effect on the next request.'
    );
    assert.equal(
        observerSavedNotice('cache', true, plugins),
        'Saved to laradumps.yaml — takes effect on the next request.'
    );
});
