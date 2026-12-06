import { test } from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import { groupByTime, groupFile, groupLabel } from './dumpGrouping.ts';

const dump = (date_time: string, real_path = '/app/send.php', class_name = 'send.php') =>
    ({ date_time, ide_handle: { real_path, class_name, line: 1 } }) as any;

test('groupByTime keeps one group per second by default and one per minute on request', () => {
    const items = [dump('2026-11-26 12:25:20'), dump('2026-11-26 12:25:07'), dump('2026-11-26 12:24:51')];
    assert.deepEqual(Object.keys(groupByTime(items)), [
        '2026-11-26 12:25:20',
        '2026-11-26 12:25:07',
        '2026-11-26 12:24:51'
    ]);
    assert.deepEqual(
        Object.entries(groupByTime(items, 'minute')).map(([key, group]) => [key, group.length]),
        [
            ['2026-11-26 12:25', 2],
            ['2026-11-26 12:24', 1]
        ]
    );
});

test('groupLabel names the day like Messages', () => {
    const now = dayjs('2026-11-26 15:00');
    assert.equal(groupLabel('2026-11-26 12:25', now), 'Today 12:25');
    assert.equal(groupLabel('2026-11-25 18:03', now), 'Yesterday 18:03');
    assert.equal(groupLabel('2026-11-23 09:00', now), 'Mon 09:00');
    assert.equal(groupLabel('2026-11-03 18:03', now), 'Nov 3 18:03');
    assert.equal(groupLabel('2025-11-03 18:03', now), 'Nov 3, 2025 18:03');
});

test('groupLabel takes the region clock when given one', () => {
    const now = dayjs('2026-11-26 15:00');
    assert.equal(
        groupLabel('2026-11-25 18:03', now, (at) => at.format('h:mm A')),
        'Yesterday 6:03 PM'
    );
    assert.equal(
        groupLabel('2026-11-26 12:25', now, () => undefined),
        'Today 12:25'
    );
});

test('groupFile lifts the file only when the whole group shares it', () => {
    assert.equal(groupFile([dump('x'), dump('y')]), 'send.php');
    assert.equal(groupFile([dump('x'), dump('y', '/app/web.php', 'web.php')]), null);
    assert.equal(groupFile([dump('x', '', 'empty')]), null);
});
