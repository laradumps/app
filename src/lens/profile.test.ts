import assert from 'node:assert/strict';
import test from 'node:test';
import { profileOf, profileRows, profileTypes, type LensProfile, type ProfileEntry } from './profile.ts';
import { typeColors } from '../shared/profile.ts';

const entry = (
    id: string,
    type: string,
    name: string,
    start: number,
    duration: number | null,
    parent: string | null,
    extra: Partial<ProfileEntry> = {}
): ProfileEntry => ({
    id,
    type,
    name,
    start_ms: start,
    duration_ms: duration,
    parent_id: parent,
    ...extra
});

const profile: LensProfile = {
    label: 'GET /orders',
    total_duration_ms: 200,
    entries: [
        entry('root', 'app', 'app(start)', 0, 200, null, { self_duration_ms: 50 }),
        entry('ctl', 'controller', 'OrderController@index', 10, 120, 'root', { self_duration_ms: 70 }),
        entry('q2', 'sql', 'select * from items', 90, 4, 'ctl', { self_duration_ms: 4 }),
        entry('q1', 'sql', 'select * from orders', 20, 30, 'ctl', { self_duration_ms: 30 }),
        entry('ev', 'event', 'event(OrderViewed)', 150, null, 'root'),
        entry('m', 'method', 'fn', 160, 16, 'gone', {
            metadata: { function: 'App\\Services\\Pricing::total' },
            self_duration_ms: 16
        })
    ]
};

test('profileOf takes the last profiler payload of the record', () => {
    const older = { ...profile, label: 'older' };
    assert.equal(profileOf(undefined), null);
    assert.equal(
        profileOf([
            { type: 'queries', body: {} },
            { type: 'profiler', body: { label: 'x' } }
        ]),
        null
    );
    assert.equal(
        profileOf([{ type: 'profiler', body: older }, { type: 'dump' }, { type: 'profiler', body: profile }]),
        profile
    );
});

test('rows follow the tree in start order with the app colors and labels', () => {
    const rows = profileRows(profile);

    assert.deepEqual(
        rows.map((r) => [r.entry.id, r.depth]),
        [
            ['root', 0],
            ['ctl', 1],
            ['q1', 2],
            ['q2', 2],
            ['ev', 1],
            ['m', 0]
        ]
    );
    assert.equal(rows[0].color, 'bg-base-content/20');
    assert.equal(rows[1].color, `${typeColors.controller} hover:opacity-80`);
    assert.equal(rows[5].label, 'Pricing::total');
    assert.equal(rows[1].children, 2);
});

test('bars sit at their share of the request and instants stay visible', () => {
    const rows = profileRows(profile);
    const ctl = rows.find((r) => r.entry.id === 'ctl')!;
    const ev = rows.find((r) => r.entry.id === 'ev')!;
    const q2 = rows.find((r) => r.entry.id === 'q2')!;

    assert.equal(ctl.left, 5);
    assert.equal(ctl.width, 60);
    assert.equal(ev.width, 1.5);
    assert.equal(q2.width, 2);
    assert.equal(ctl.slow, true);
    assert.equal(q2.slow, false);
    assert.equal(rows[0].slow, false);
});

test('hidden types drop out but keep their children, collapsed rows hide their subtree', () => {
    const hidden = profileRows(profile, { hidden: new Set(['controller']) });
    assert.deepEqual(
        hidden.filter((r) => r.entry.parent_id === 'ctl').map((r) => [r.entry.id, r.depth]),
        [
            ['q1', 1],
            ['q2', 1]
        ]
    );

    const collapsed = profileRows(profile, { collapsed: new Set(['ctl']) });
    assert.deepEqual(
        collapsed.map((r) => r.entry.id),
        ['root', 'ctl', 'ev', 'm']
    );
});

test('search lists matches flat, even inside collapsed rows', () => {
    const rows = profileRows(profile, { query: 'ORDERS', collapsed: new Set(['ctl']) });
    assert.deepEqual(
        rows.map((r) => [r.entry.id, r.depth]),
        [['q1', 0]]
    );
});

test('type legend counts entries in the app order and prefers the server summary', () => {
    assert.deepEqual(
        profileTypes(profile).map((t) => [t.type, t.label, t.count, t.ms]),
        [
            ['app', 'App', 1, 50],
            ['event', 'Events', 1, 0],
            ['sql', 'SQL', 2, 34],
            ['controller', 'Controller', 1, 70],
            ['method', 'Method', 1, 16]
        ]
    );

    const summarized = { ...profile, summary: { by_type: { sql: { count: 9, total_duration_ms: 12.5 } } } };
    assert.deepEqual(
        profileTypes(summarized).find((t) => t.type === 'sql'),
        { type: 'sql', label: 'SQL', count: 9, ms: 12.5 }
    );
});
