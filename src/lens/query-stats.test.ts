import assert from 'node:assert/strict';
import test from 'node:test';
import { SLOW_QUERY_MS, setSlowQueryMs, slowQueryMs } from './query-stats.ts';

test('the slow query threshold follows the app and falls back to the default', () => {
    setSlowQueryMs(250);
    assert.equal(slowQueryMs.value, 250);
    setSlowQueryMs('nope');
    assert.equal(slowQueryMs.value, SLOW_QUERY_MS);
    setSlowQueryMs(0);
    assert.equal(slowQueryMs.value, SLOW_QUERY_MS);
});
