import assert from 'node:assert/strict';
import test from 'node:test';
import { columnsFor, formatCell, formatDuration, pick } from './live.ts';

test('pick walks a dotted path and stops on missing parts', () => {
    const detail = { trackers: [{ url: 'a' }], status: { tracking: true } };
    assert.deepEqual(pick(detail, 'trackers'), [{ url: 'a' }]);
    assert.equal(pick(detail, 'status.tracking'), true);
    assert.equal(pick(detail, 'status.nope.deeper'), undefined);
    assert.equal(pick(detail, null), detail);
});

test('formatCell renders durations, booleans and empties', () => {
    assert.equal(formatDuration(5), '5s');
    assert.equal(formatDuration(65), '1m 05s');
    assert.equal(formatDuration(3725), '1h 02m 05s');
    assert.equal(formatCell(65, 'duration'), '1m 05s');
    assert.equal(formatCell(true, null), 'yes');
    assert.equal(formatCell(null, null), '—');
});

test('columnsFor falls back to the keys of the first row', () => {
    assert.deepEqual(
        columnsFor([{ url: 'a', seconds: 2 }], []).map((c) => c.key),
        ['url', 'seconds']
    );
    assert.deepEqual(columnsFor([], []), []);
});
