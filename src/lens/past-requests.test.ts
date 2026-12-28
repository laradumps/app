import assert from 'node:assert/strict';
import test from 'node:test';
import { itemsInView, offPageIdsOf, pageRequestsOf, withPastRequest } from './past-requests.ts';
import { LENS_OBSERVERS } from './settings.ts';

const rec = (id: string, started_at: number) =>
    ({ id, started_at, kind: 'page', method: 'GET', path: `/${id}` }) as any;

test('puts a request opened from History in time order, once', () => {
    const live = [rec('a', 10), rec('c', 30)];
    const past = rec('b', 20);

    assert.deepEqual(
        withPastRequest(live, past).map((r) => r.id),
        ['a', 'b', 'c']
    );
    assert.deepEqual(
        withPastRequest(withPastRequest(live, past), past).map((r) => r.id),
        ['a', 'b', 'c']
    );
    assert.deepEqual(
        withPastRequest(live, rec('z', 99)).map((r) => r.id),
        ['a', 'c', 'z']
    );
});

test('counts a request opened from History as a page request, so Home includes it', () => {
    const backend = new Set(['job1']);
    const requests = withPastRequest([rec('a', 10), rec('job1', 15)], rec('b', 20));

    assert.deepEqual(
        pageRequestsOf(requests, backend).map((r) => r.id),
        ['a', 'b']
    );
});

test('lists of "All requests" skip backend records like Home does', () => {
    const backend = new Set(['curl']);
    const requests = [rec('curl', 5), rec('a', 10), rec('b', 20)];
    const items = [
        { id: 1, request_id: 'curl' },
        { id: 2, request_id: 'a' },
        { id: 3, request_id: 'b' },
        { id: 4, request_id: null }
    ];
    const ids = (selected: string | null, records = requests) =>
        itemsInView(items, selected, offPageIdsOf(records, backend)).map((i) => i.id);

    assert.deepEqual(ids(null), [2, 3, 4]);
    assert.deepEqual(ids('a'), [2]);
    assert.deepEqual(ids('curl'), [1]);
    assert.deepEqual(ids(null, [rec('curl', 5)]), [1, 2, 3, 4]);
});

test('offers History as a setting', () => {
    assert.ok(LENS_OBSERVERS.some((o) => o.key === 'history'));
});
