import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterableColors } from './dumpColors.ts';

test('offers only the colors in use, in a fixed order, and never the default gray', () => {
    assert.deepEqual(filterableColors([{ color: 'gray' }, {}], []), []);
    assert.deepEqual(filterableColors([{ color: 'green' }, { color: 'red' }, { color: 'green' }], []), [
        'red',
        'green'
    ]);
});

test('keeps an active color on offer after its dumps are gone, so the filter can be turned off', () => {
    assert.deepEqual(filterableColors([], ['blue']), ['blue']);
});
