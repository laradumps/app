import assert from 'node:assert/strict';
import test from 'node:test';
import { channelForBeta, selectDmgFile } from './update-channel.ts';

test('channelForBeta toggles prerelease and beta channel cleanly', () => {
    assert.deepEqual(channelForBeta(false), { allowPrerelease: false, channel: 'latest' });
    assert.deepEqual(channelForBeta(true), { allowPrerelease: true, channel: 'beta' });
});

test('selectDmgFile prefers matching architecture and falls back to universal DMG', () => {
    const split = [{ url: 'LaraDumps-5.0.0-beta.1-x64.dmg' }, { url: 'LaraDumps-5.0.0-beta.1-arm64.dmg' }];
    assert.equal(selectDmgFile(split, 'arm64')?.url, 'LaraDumps-5.0.0-beta.1-arm64.dmg');
    assert.equal(selectDmgFile(split, 'x64')?.url, 'LaraDumps-5.0.0-beta.1-x64.dmg');

    const universal = [{ url: 'LaraDumps-4.20.1-universal.dmg' }, { url: 'LaraDumps-4.20.1-arm64-mac.zip' }];
    assert.equal(selectDmgFile(universal, 'arm64')?.url, 'LaraDumps-4.20.1-universal.dmg');
});
