import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, isUserDump, passesHibernation, statusClickAction, statusRows, trayCount, type StatusInput } from './tray-status.ts';

const base: StatusInput = {
    ports: [{ port: 9191, error: '' }],
    mcp: { enabled: false, running: false, port: 3002 },
    xdebug: { listening: false, mode: 'off' },
    ssh: null
};

const row = (input: Partial<StatusInput>, label: string, now = 100_000) =>
    statusRows({ ...base, ...input }, now).find((r) => r.label === label);

test('tray status: app row reports the port error, pause and the last dump', () => {
    assert.deepEqual(row({ ports: [{ port: 9191, error: 'EADDRINUSE' }] }, 'App'), {
        label: 'App',
        detail: 'not receiving · port 9191 in use',
        tone: 'bad'
    });
    assert.equal(row({ ports: [] }, 'App')?.detail, 'not receiving');
    const one = [
        { port: 9191, error: '' },
        { port: 9292, error: 'EADDRINUSE' }
    ];
    assert.deepEqual(row({ ports: one }, 'App'), {
        label: 'App',
        detail: 'receiving, not on port 9292 · no dumps yet',
        tone: 'warn'
    });
    assert.equal(row({}, 'App')?.detail, 'receiving · no dumps yet');
    assert.deepEqual(row({ lastDumpAt: 88_000 }, 'App'), { label: 'App', detail: 'receiving · last dump 12s ago', tone: 'ok' });
    assert.equal(row({ paused: true, lastDumpAt: 88_000 }, 'App')?.tone, 'warn');
});

test('tray status: xdebug shows the container switch before the listener', () => {
    assert.equal(row({ xdebug: { listening: true, mode: 'arming' } }, 'Xdebug')?.tone, 'warn');
    assert.equal(row({ xdebug: { listening: true, mode: 'failed' } }, 'Xdebug')?.tone, 'bad');
    assert.equal(row({ xdebug: { listening: true, mode: 'debug' } }, 'Xdebug')?.detail, 'listening · container in debug mode');
    assert.equal(row({ xdebug: { listening: true, mode: 'off' } }, 'Xdebug')?.detail, 'listening');
    assert.equal(row({}, 'Xdebug')?.tone, 'off');
});

test('tray status: MCP enabled without a running server is an error', () => {
    assert.equal(row({ mcp: { enabled: true, running: false, port: 3002 } }, 'MCP')?.tone, 'bad');
    assert.equal(row({ mcp: { enabled: true, running: true, port: 3002 } }, 'MCP')?.detail, 'on · port 3002');
});

test('tray status: lens and ssh', () => {
    assert.equal(row({}, 'Lens')?.detail, 'no project open');
    assert.equal(row({ lens: true }, 'Lens')?.tone, 'ok');
    assert.equal(row({ ssh: 'staging' }, 'SSH tunnel')?.detail, 'staging → 9191');
});

test('tray status: relative time', () => {
    assert.equal(ago(-5), '0s ago');
    assert.equal(ago(59_000), '59s ago');
    assert.equal(ago(125_000), '2 min ago');
    assert.equal(ago(3 * 3_600_000), '3 h ago');
    assert.equal(ago(50 * 3_600_000), '2 d ago');
});

test('tray status: hibernation keeps ds() dumps and their updates, drops observers', () => {
    assert.equal(passesHibernation('dump'), true);
    assert.equal(passesHibernation('table'), true);
    assert.equal(passesHibernation('label'), true);
    assert.equal(passesHibernation('queries'), false);
    assert.equal(passesHibernation('log_application'), false);
    assert.equal(passesHibernation('jobs'), false);
    assert.equal(isUserDump('label'), false);
    assert.equal(row({ hibernating: true, lastDumpAt: 88_000 }, 'App')?.detail, 'hibernating, ds() only · last dump 12s ago');
});

test('tray status: click action reveals last dump, toggles lens when project is open, or reveals window', () => {
    assert.equal(statusClickAction('App', true, true), 'reveal-dump');
    assert.equal(statusClickAction('App', false, true), 'reveal');
    assert.equal(statusClickAction('Lens', false, true), 'toggle-lens');
    assert.equal(statusClickAction('Lens', true, false), 'reveal');
    assert.equal(statusClickAction('MCP', true, true), 'reveal');
});

test('tray status: counter title', () => {
    assert.equal(trayCount(0), '');
    assert.equal(trayCount(7), '7');
    assert.equal(trayCount(100), '99+');
});
