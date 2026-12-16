import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration } from './duration.ts';

test('formatDuration keeps the time_track wording', () => {
    assert.equal(formatDuration(0), '0 seconds');
    assert.equal(formatDuration(450), '0.45 seconds');
    assert.equal(formatDuration(1000), '1 second');
    assert.equal(formatDuration(1500), '1.5 seconds');
    assert.equal(formatDuration(-1500), '1.5 seconds');
    assert.equal(formatDuration(65_000), '1 minute, 5 seconds');
    assert.equal(formatDuration(7_380_000), '2 hours, 3 minutes');
});
