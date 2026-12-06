import assert from 'node:assert/strict';
import test from 'node:test';
import {
    isBetaChannelActive,
    isPrereleaseVersion,
    selectDmgFile,
    shouldUseDmgForMacUpdate,
    updateChannelConfig
} from './update-channel.ts';

test('isPrereleaseVersion detects prerelease suffixes', () => {
    assert.equal(isPrereleaseVersion('5.0.0-beta.1'), true);
    assert.equal(isPrereleaseVersion('5.0.0-alpha.2'), true);
    assert.equal(isPrereleaseVersion('5.0.0'), false);
    assert.equal(isPrereleaseVersion('4.20.1'), false);
    assert.equal(isPrereleaseVersion(''), false);
});

test('isBetaChannelActive checks both version and opt-in setting', () => {
    assert.equal(isBetaChannelActive('5.0.0-beta.1', false), true);
    assert.equal(isBetaChannelActive('5.0.0', true), true);
    assert.equal(isBetaChannelActive('5.0.0', false), false);
});

test('updateChannelConfig handles beta tracking and 4.x restore', () => {
    assert.deepEqual(updateChannelConfig({ betaChannel: false, version: '5.0.0' }), {
        channel: 'latest',
        allowPrerelease: false,
        allowDowngrade: false
    });
    assert.deepEqual(updateChannelConfig({ betaChannel: false, version: '5.0.0-beta.1' }), {
        channel: 'beta',
        allowPrerelease: true,
        allowDowngrade: false
    });
    assert.deepEqual(updateChannelConfig({ betaChannel: true, restoreStable: true, version: '5.0.0-beta.1' }), {
        channel: 'latest',
        allowPrerelease: false,
        allowDowngrade: true
    });
});

test('selectDmgFile matches macOS architecture and falls back safely', () => {
    const files = [
        { url: 'LaraDumps-4.20.1.dmg' },
        { url: 'LaraDumps-4.20.1-arm64.dmg' },
        { url: 'LaraDumps-4.20.1.zip' }
    ];

    assert.equal(selectDmgFile(files, 'arm64')?.url, 'LaraDumps-4.20.1-arm64.dmg');
    assert.equal(selectDmgFile(files, 'x64')?.url, 'LaraDumps-4.20.1.dmg');
    assert.equal(selectDmgFile([{ url: 'LaraDumps-4.20.1.zip' }], 'arm64'), undefined);
});

test('shouldUseDmgForMacUpdate keeps the DMG path for 4.x downgrades and unsigned prereleases', () => {
    assert.equal(shouldUseDmgForMacUpdate('4.20.1'), true);
    assert.equal(shouldUseDmgForMacUpdate(' 4.0.0 '), true);
    assert.equal(shouldUseDmgForMacUpdate('5.0.0-beta.1'), true);
    assert.equal(shouldUseDmgForMacUpdate('5.0.0'), false);
    assert.equal(shouldUseDmgForMacUpdate(undefined), false);
});
