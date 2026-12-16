import assert from 'node:assert/strict';
import test from 'node:test';
import { JOB_POLL_MS, POLL_MAX_MS, POLL_MS, resolveNextPollDelay, resolvePollBase } from './useLensPolling.ts';

test('resolvePollBase speeds up polling when jobs are waiting', () => {
    assert.equal(resolvePollBase(0), POLL_MS);
    assert.equal(resolvePollBase(2), JOB_POLL_MS);
});

test('resolveNextPollDelay resets on active tick and backs off up to POLL_MAX_MS when inactive', () => {
    assert.equal(resolveNextPollDelay(20000, true, 0), POLL_MS);
    assert.equal(resolveNextPollDelay(20000, true, 1), JOB_POLL_MS);
    assert.equal(resolveNextPollDelay(5000, false, 0), 10000);
    assert.equal(resolveNextPollDelay(20000, false, 0), POLL_MAX_MS);
});
