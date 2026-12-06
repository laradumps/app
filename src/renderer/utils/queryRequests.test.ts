import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestsOf } from './queryRequests.ts';

const q = (request_id: string, extra: Record<string, any> = {}, time = 1) => ({
    request_id,
    sent_at: 100,
    queries: { method: 'GET', uri: 'orders/1', origin: 'http', kind: null, query: { time }, ...extra }
});

test('groups queries by request in arrival order with counts and query time', () => {
    const items = [q('a', {}, 2), q('b', { origin: 'console', argv: ['artisan', 'migrate', '--force'] }), q('a', {}, 3), q('a', { transaction: 'begin' })];
    const { requests, byRequest, counts } = requestsOf(items);

    assert.deepEqual(requests.map((r) => [r.id, r.kind, r.method, r.path, r.duration_ms]), [
        ['a', 'page', 'GET', '/orders/1', 5],
        ['b', 'command', 'ARTISAN', 'migrate --force', 1]
    ]);
    assert.equal(byRequest.get('a')!.length, 3);
    assert.deepEqual(counts, { a: { queries: 2 }, b: { queries: 1 } });
});

test('labels jobs and ajax kinds', () => {
    const { requests } = requestsOf([
        { ...q('j'), related_job: { display_name: 'App\\Jobs\\ShipOrder' } },
        q('x', { kind: 'livewire', method: 'POST', uri: 'livewire/update' })
    ]);
    assert.deepEqual(requests.map((r) => [r.kind, r.method, r.path]), [
        ['job', 'JOB', 'App\\Jobs\\ShipOrder'],
        ['livewire', 'POST', '/livewire/update']
    ]);
});
