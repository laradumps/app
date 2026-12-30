import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZE, bucketFor, dropOldest, newestFirst, showWaiting } from './pagedBuckets.ts';

const log = (id: number) => ({ log_id: `log_${id}`, created_at: new Date(id * 1000) });
const bucket = (...ids: number[]) => Object.fromEntries(ids.map((id) => [`log_${id}`, log(id)]));
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

test('new entries wait once the first page is full, known ones stay where they are', () => {
    const shown = bucket(...range(0, PAGE_SIZE));
    const waiting = bucket(90);

    const first = bucket(1);
    assert.equal(bucketFor(first, {}, 'log_2'), first);
    assert.equal(bucketFor(shown, waiting, 'log_3'), shown);
    assert.equal(bucketFor(shown, waiting, 'log_90'), waiting);
    assert.equal(bucketFor(shown, waiting, 'log_99'), waiting);
});

test('the oldest entries go first and the kept one stays', () => {
    const items = bucket(5, 1, 4, 2, 3);

    dropOldest(items, 2, (item) => item.created_at, 'log_1');

    assert.deepEqual(Object.keys(items).sort(), ['log_1', 'log_4', 'log_5']);
});

test('one page of waiting entries is shown, oldest first', () => {
    const shown = {};
    const waiting = bucket(...range(0, PAGE_SIZE + 3).reverse());

    showWaiting(shown, waiting, false);

    assert.equal(Object.keys(shown).length, PAGE_SIZE);
    assert.deepEqual(Object.keys(waiting).sort(), ['log_25', 'log_26', 'log_27']);
});

test('logs of the same millisecond are listed newest first, whatever their id looks like', () => {
    const at = (time: number, ...ids: string[]) => ids.map((log_id) => ({ log_id, created_at: new Date(time) }));
    const ids = (items: ReturnType<typeof at>) => newestFirst(items).map((item) => item.log_id);
    const [a, b, c, d] = ['log_6f1c2b9a-6d3e', 'log_0b52aa10-11aa', 'log_f0000000-9c1d', 'log_3a7d1e55-77bb'];

    assert.deepEqual(ids([...at(1, a, b), ...at(2, c, d)]), [d, c, b, a]);
    assert.deepEqual(ids(at(1, 'tail_12', 'tail_9', 'tail_10')), ['tail_12', 'tail_10', 'tail_9']);
});
