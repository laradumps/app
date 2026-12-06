import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { describeCrash, isTransientNetworkError, recordCrash, shouldRelaunch, takeCrash, type Crash } from './crash-report.ts';

const crash: Crash = {
    at: 1_000_000,
    where: 'main',
    reason: 'TypeError: x is undefined',
    detail: 'at foo',
    version: '5.0.0'
};

test('a recorded crash is read once, then gone', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crash-')), 'last-crash.json');
    assert.equal(takeCrash(file), null);
    recordCrash(file, crash);
    assert.deepEqual(takeCrash(file), crash);
    assert.equal(takeCrash(file), null);
});

test('a second crash within a minute does not relaunch again', () => {
    assert.equal(shouldRelaunch(null, crash.at), true);
    assert.equal(shouldRelaunch(crash, crash.at + 30_000), false);
    assert.equal(shouldRelaunch(crash, crash.at + 61_000), true);
});

test('the description names the version, the place and the reason', () => {
    const text = describeCrash(crash);
    assert.match(text, /^LaraDumps 5\.0\.0, /);
    assert.match(text, /App: TypeError: x is undefined\nat foo$/);
});

test('transient network errors are detected cleanly', () => {
    assert.equal(isTransientNetworkError(new Error('net::ERR_NETWORK_CHANGED')), true);
    assert.equal(isTransientNetworkError(new Error('net::ERR_INTERNET_DISCONNECTED')), true);
    assert.equal(isTransientNetworkError(Object.assign(new Error('reset'), { code: 'ECONNRESET' })), true);
    assert.equal(isTransientNetworkError(new TypeError('Cannot read properties of undefined')), false);
    assert.equal(isTransientNetworkError(null), false);
});
