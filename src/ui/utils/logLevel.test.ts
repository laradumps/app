import assert from 'node:assert/strict';
import test from 'node:test';
import { levelBucket } from './logLevel.ts';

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
