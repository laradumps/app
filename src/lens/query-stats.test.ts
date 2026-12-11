import assert from 'node:assert/strict';
import test from 'node:test';
import { SLOW_QUERY_MS, longSqlLabel, queryStatsOf, setSlowQueryMs, slowQueryMs } from './query-stats.ts';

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

test('an N+1 needs the same query from the same call stack, not one helper reached from several callers', () => {
    const run = (site: string, from: string) =>
        ({
            request_id: 'r1',
            ide_handle: { class_name: 'MeasureTrackedTime', line: 78, real_path: '/app/MeasureTrackedTime.php' },
            queries: {
                query: {
                    sql: `select user_id from time_entries where user_id in (1, 2) and started_at >= '${from}'`,
                    pattern: 'select user_id from time_entries where user_id in (?, ?) and started_at >= ?',
                    site
                }
            }
        }) as never;

    const callers = [
        run('kpis-current', '2026-12-01'),
        run('kpis-previous', '2026-11-01'),
        run('utilization', '2026-12-10')
    ];
    assert.equal(queryStatsOf(callers).nPlusOne, 0);

    const loop = [run('loop', '2026-12-01'), run('loop', '2026-12-02'), run('loop', '2026-12-03')];
    assert.equal(queryStatsOf(loop).nPlusOne, 1);
    assert.equal(queryStatsOf(loop).nPlusOneGroups[0].runs, 3);
});

test('one duplicate repeated across requests is one group that names every request and source', () => {
    const roles = (request: string, file: string, line: number) =>
        ({
            request_id: request,
            ide_handle: { class_name: file, line, real_path: `/app/${file}.php` },
            queries: {
                query: {
                    sql: 'select * from roles order by name asc',
                    pattern: 'select * from roles order by name asc'
                }
            }
        }) as never;

    const items = ['r1', 'r2', 'r3'].flatMap((request) => [
        roles(request, 'BuildDashboardFilterOptions', 98),
        roles(request, 'BuildReportFilterOptions', 86)
    ]);
    const stats = queryStatsOf(items);

    assert.equal(stats.duplicateGroups.length, 1);
    assert.equal(stats.duplicateGroups[0].runs, 2);
    assert.equal(stats.duplicateGroups[0].requests, 3);
    assert.deepEqual(stats.duplicateGroups[0].sources, [
        'BuildDashboardFilterOptions:98',
        'BuildReportFilterOptions:86'
    ]);
    assert.equal(stats.duplicates, 6);
});

test('long SQL gets a size label from 1,000 characters', () => {
    assert.equal(longSqlLabel('x'.repeat(999)), null);
    assert.equal(longSqlLabel('x'.repeat(1000)), '1k chars');
    assert.equal(longSqlLabel('x'.repeat(4120)), '4.1k chars');
});
