import assert from 'node:assert/strict';
import test from 'node:test';
import { filterableLevels, levelBucket } from './logLevel.ts';

test('Laravel levels fall into the four level chips', () => {
    assert.deepEqual(['emergency', 'alert', 'CRITICAL', 'error'].map(levelBucket), [
        'error',
        'error',
        'error',
        'error'
    ]);
    assert.equal(levelBucket('warning'), 'warning');
    assert.deepEqual(['notice', 'INFO'].map(levelBucket), ['info', 'info']);
    assert.deepEqual(['debug', '', 'trace'].map(levelBucket), ['debug', 'debug', 'debug']);
});

test('offers only the levels that have entries, and nothing when there are none', () => {
    assert.deepEqual(filterableLevels({ error: 0, warning: 0, info: 0, debug: 0 }, null), []);
    assert.deepEqual(filterableLevels({ error: 2, warning: 0, info: 0, debug: 5 }, null), ['error', 'debug']);
});

test('keeps an active level on offer after its entries are gone, so the filter can be turned off', () => {
    assert.deepEqual(filterableLevels({ error: 0, warning: 0, info: 1, debug: 0 }, 'error'), ['error', 'info']);
});
