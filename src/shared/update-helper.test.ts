import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUpdateDiagnostics, formatUpdateBytes, normalizeDownloadProgress } from './update-helper.ts';

test('formatUpdateBytes formats byte sizes cleanly', () => {
    assert.equal(formatUpdateBytes(0), '0 B');
    assert.equal(formatUpdateBytes(-10), '0 B');
    assert.equal(formatUpdateBytes(512), '512 B');
    assert.equal(formatUpdateBytes(640 * 1024), '640 KB');
    assert.equal(formatUpdateBytes(63 * 1024 * 1024), '63.0 MB');
    assert.equal(formatUpdateBytes(1.5 * 1024 * 1024 * 1024), '1.50 GB');
});

test('normalizeDownloadProgress supports electron-updater and electron-dl shapes', () => {
    assert.deepEqual(
        normalizeDownloadProgress({
            percent: 64.4,
            transferredBytes: 63 * 1024 * 1024,
            totalBytes: 98.4 * 1024 * 1024
        }),
        {
            percent: 64,
            transferredBytes: 63 * 1024 * 1024,
            totalBytes: 98.4 * 1024 * 1024
        }
    );

    assert.deepEqual(
        normalizeDownloadProgress({
            percent: 42.6,
            transferred: 1000,
            total: 2350
        }),
        {
            percent: 43,
            transferredBytes: 1000,
            totalBytes: 2350
        }
    );

    assert.deepEqual(
        normalizeDownloadProgress({
            percent: 0.5,
            transferredBytes: 500,
            totalBytes: 1000
        }),
        {
            percent: 50,
            transferredBytes: 500,
            totalBytes: 1000
        }
    );

    assert.deepEqual(normalizeDownloadProgress({ percent: 150 }), {
        percent: 100,
        transferredBytes: 0,
        totalBytes: 0
    });
});

test('buildUpdateDiagnostics builds shareable support info', () => {
    const report = buildUpdateDiagnostics({
        appVersion: '5.0.0-beta.11',
        platform: 'darwin',
        channel: 'beta',
        status: 'error',
        targetVersion: '5.0.0-beta.12',
        error: 'timeout'
    });

    assert.match(report, /LaraDumps: 5\.0\.0-beta\.11/);
    assert.match(report, /Platform: darwin/);
    assert.match(report, /Channel: beta/);
    assert.match(report, /Updater state: error/);
    assert.match(report, /Target version: 5\.0\.0-beta\.12/);
    assert.match(report, /Last error: timeout/);
});
