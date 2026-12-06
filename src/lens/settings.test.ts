import assert from 'node:assert/strict';
import test from 'node:test';
import { hiddenTabsWithCounts, LENS_OBSERVERS } from './settings.ts';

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

test('exposes all ten yaml lens.observers keys in Settings order', () => {
    assert.deepEqual(
        LENS_OBSERVERS.map((o) => o.key),
        ['livewire', 'cache', 'gate', 'commands', 'scheduled_commands', 'eloquent', 'events', 'views', 'notifications', 'request']
    );
});
