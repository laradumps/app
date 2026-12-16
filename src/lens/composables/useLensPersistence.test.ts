import assert from 'node:assert/strict';
import test from 'node:test';
import {
    BAR_HEIGHT,
    buildMutedCookie,
    clampInitialDrawerHeight,
    clampPanelWidth,
    MUTE_COOKIE,
    parseMutedTabs,
    parseStoredState,
    serializeStoredState
} from './useLensPersistence.ts';

test('parseStoredState parses valid JSON and returns null on invalid or empty values', () => {
    assert.deepEqual(parseStoredState('{"tab":"queries","height":400}'), { tab: 'queries', height: 400 });
    assert.equal(parseStoredState(null), null);
    assert.equal(parseStoredState(''), null);
    assert.equal(parseStoredState('{bad json'), null);
});

test('serializeStoredState serializes drawer persistence payload', () => {
    const json = serializeStoredState({
        open: true,
        tab: 'queries',
        height: 360,
        pinned: true,
        collapsed: false,
        panelOpen: true,
        panelWidth: 280,
        scope: 'http'
    });
    assert.deepEqual(JSON.parse(json), {
        open: true,
        tab: 'queries',
        height: 360,
        pinned: true,
        collapsed: false,
        panelOpen: true,
        panelWidth: 280,
        scope: 'http'
    });
});

test('clampPanelWidth and clampInitialDrawerHeight enforce viewport bounds', () => {
    assert.equal(clampPanelWidth(120, 1400), 200);
    assert.equal(clampPanelWidth(900, 1400), 700);
    assert.equal(clampPanelWidth(300, 320), 200);
    assert.equal(clampInitialDrawerHeight(400, 1000), 400);
    assert.equal(clampInitialDrawerHeight(BAR_HEIGHT - 1, 1000), 340);
    assert.equal(clampInitialDrawerHeight(900, 1000), 340);
    assert.equal(clampInitialDrawerHeight(undefined, 1000), 340);
});

test('parseMutedTabs filters unknown tabs and buildMutedCookie formats expiry', () => {
    const valid = { queries: 'Queries', logs: 'Logs' };
    const parsed = parseMutedTabs(`other=1; ${MUTE_COOKIE}=queries%2Cunknown%2Clogs`, valid);
    assert.deepEqual([...parsed], ['queries', 'logs']);

    assert.equal(
        buildMutedCookie(['queries', 'logs']),
        `${MUTE_COOKIE}=queries%2Clogs; path=/; SameSite=Lax; max-age=31536000`
    );
    assert.equal(buildMutedCookie([]), `${MUTE_COOKIE}=; path=/; SameSite=Lax; max-age=0`);
});
