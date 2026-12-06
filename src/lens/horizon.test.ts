import assert from 'node:assert/strict';
import test from 'node:test';
import { jobHorizonUrl } from './horizon.ts';
import type { LensJob } from './records.ts';

const job = (status: string, horizon: string | null = 'http://shop.test/horizon'): LensJob => ({
    key: 'a1b2',
    request_id: 'r1',
    name: 'App\\Jobs\\ShipOrder',
    status,
    queued_at: null,
    started_at: null,
    ended_at: null,
    dump: null,
    exception: '',
    record_id: null,
    horizon
});

test('horizon link follows the job status to the Horizon page that lists it', () => {
    assert.equal(jobHorizonUrl(job('Queued')), 'http://shop.test/horizon/jobs/pending/a1b2');
    assert.equal(jobHorizonUrl(job('Processing')), 'http://shop.test/horizon/jobs/pending/a1b2');
    assert.equal(jobHorizonUrl(job('Processed')), 'http://shop.test/horizon/jobs/completed/a1b2');
    assert.equal(jobHorizonUrl(job('Failed')), 'http://shop.test/horizon/failed/a1b2');
    assert.equal(jobHorizonUrl(job('Processed', null)), null);
});
