import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artisanRows, cacheRows, gateRows, screensOf } from './recorded-rows.ts';

const src = { file: 'C:\\shop\\app\\Policy.php', line: 9 };
const record = {
    payloads: [
        { id: 'g1', type: 'gate', src, body: { ability: 'update', result: 'allowed', target: 'Order' } },
        { type: 'gate', gate: { ability: 'delete', result: 'other' } },
        { id: 'c1', type: 'cache', body: { op: 'hit', key: 'k', store: 'redis', value: 1, expiration: 60 } },
        { id: 'a1', type: 'command', body: { command: 'migrate', exit_code: 0, options: { force: true } } },
        { id: 's1', type: 'schedule', body: { command: 'prune', expression: '* * * * *', output: 'ok' } },
        { id: 'l1', type: 'lens_screen', body: { id: 'health', label: 'Health', count: 1 } },
        { id: 'l2', type: 'lens_screen', body: {} },
        null
    ]
};

test('each kind of row reads only its own payloads', () => {
    assert.deepEqual(gateRows(record), [
        { id: 'g1', ability: 'update', result: 'allowed', target: 'Order', source: 'Policy.php:9' },
        { id: '1', ability: 'delete', result: 'denied', target: '', source: '' }
    ]);
    assert.deepEqual(cacheRows(record), [
        { id: 'c1', op: 'hit', key: 'k', store: 'redis', value: 1, expiration: 60, source: '' }
    ]);
    assert.deepEqual(
        artisanRows(record).map(({ kind, exitCode, detail, options, output }) => [
            kind,
            exitCode,
            detail,
            options,
            output
        ]),
        [
            ['command', 0, '', { force: true }, ''],
            ['schedule', null, '* * * * *', undefined, 'ok']
        ]
    );
    assert.deepEqual(
        screensOf(record).map((screen) => screen.id),
        ['health']
    );
});

test('a request without payloads has no rows', () => {
    assert.deepEqual([gateRows(null), cacheRows({}), artisanRows({}), screensOf(null)], [[], [], [], []]);
});
