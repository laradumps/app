import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    captureFromConfig,
    isWelcomeDump,
    LENS_EXTRA_OBSERVERS,
    pluginsChanged,
    pluginsToEnable,
    shouldOnboard,
    tinkerCommand
} from './onboarding.ts';

const plugin = (id: string, installed: boolean, enabled: boolean) => ({
    id,
    label: id,
    description: '',
    installed,
    enabled
});

test('the onboarding opens only for a first run', () => {
    assert.equal(shouldOnboard({ projects: 0, flag: null, seenDump: false }), true);
    assert.equal(shouldOnboard({ projects: 1, flag: null, seenDump: false }), false);
    assert.equal(shouldOnboard({ projects: 0, flag: 'skipped', seenDump: false }), false);
    assert.equal(shouldOnboard({ projects: 0, flag: null, seenDump: true }), false);
});

test('the greeting of ds:init is recognized, a user dump is not', () => {
    assert.equal(isWelcomeDump({ type: 'dump', dump: { dump: 'Welcome to the LaraDumps!' } }), true);
    assert.equal(isWelcomeDump({ type: 'dump', dump: { dump: 'Welcome back to the LaraDumps!' } }), true);
    assert.equal(isWelcomeDump({ type: 'dump', dump: { dump: 'Hello' } }), false);
});

test('plugins of packages the project does not have keep their setting', () => {
    const list = [plugin('livewire', true, true), plugin('inertia', false, true), plugin('brain', false, false)];
    assert.deepEqual(pluginsToEnable(list, []), ['inertia']);
    assert.deepEqual(pluginsToEnable(list, ['livewire']), ['livewire', 'inertia']);
    assert.equal(pluginsChanged(list, ['livewire']), false);
    assert.equal(pluginsChanged(list, []), true);
});

test('commands follow the environment that ran the setup', () => {
    assert.equal(tinkerCommand('php'), `php artisan tinker --execute="ds('Hello');"`);
    assert.equal(tinkerCommand('ddev'), `ddev artisan tinker --execute="ds('Hello');"`);
    assert.equal(tinkerCommand('sail'), `./vendor/bin/sail artisan tinker --execute="ds('Hello');"`);
});

test('the capture choices start from the config the project already has', () => {
    const config = (lens: Record<string, unknown>, app: Record<string, unknown>) => ({
        lens: { observers: lens },
        app: { observers: app }
    });
    const every = Object.fromEntries(LENS_EXTRA_OBSERVERS.map((name) => [name, true]));

    assert.deepEqual(captureFromConfig(config({ cache: true, gate: false }, { dump: false, original_dump: true })), {
        captureAll: null,
        captureDumps: false,
        keepDumps: true
    });
    assert.equal(captureFromConfig(config(every, {})).captureAll, true);
    assert.equal(captureFromConfig(config({ cache: { enabled: false } }, {})).captureAll, false);
    assert.equal(captureFromConfig({}).captureAll, false);
    assert.equal(captureFromConfig(config({}, { dump: true, original_dump: false })).keepDumps, false);
});
