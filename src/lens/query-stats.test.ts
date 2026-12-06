import assert from 'node:assert/strict';
import test from 'node:test';
import { SLOW_QUERY_MS, queryStatsOf, setSlowQueryMs, slowQueryMs } from './query-stats.ts';

test('the slow query threshold follows the app and falls back to the default', () => {
    setSlowQueryMs(250);
    assert.equal(slowQueryMs.value, 250);
    setSlowQueryMs('nope');
    assert.equal(slowQueryMs.value, SLOW_QUERY_MS);
    setSlowQueryMs(0);
    assert.equal(slowQueryMs.value, SLOW_QUERY_MS);
});

test('the N+1 hint suggests a relation only for Eloquent queries', () => {
    const loop = (eloquent?: boolean) =>
        [1, 2].map(
            (id) =>
                ({
                    request_id: 'r1',
                    ide_handle: { class_name: 'OrderController', line: 12, real_path: '/app/OrderController.php' },
                    queries: {
                        query: {
                            sql: `select * from users where id = ${id}`,
                            pattern: 'select * from users where id = ?',
                            eloquent
                        }
                    }
                }) as never
        );

    assert.equal(queryStatsOf(loop(true)).nPlusOneGroups[0].suggestion, "->with('user')");
    assert.equal(queryStatsOf(loop(false)).nPlusOneGroups[0].suggestion, null);
    assert.equal(queryStatsOf(loop()).nPlusOneGroups[0].suggestion, "->with('user')");
});
