import assert from 'node:assert/strict';
import test from 'node:test';
import type { RequestRecord } from '../request-tree';
import { buildRequestMenuItems, buildTabMenuItems, resolveHiddenTabTarget } from './useLensMenus.ts';

function makeRecord(overrides: Partial<RequestRecord> = {}): RequestRecord {
    return {
        id: 'req-2',
        kind: 'page',
        method: 'GET',
        path: '/orders',
        status: 200,
        duration_ms: 15,
        started_at: 1000,
        ...overrides
    };
}

test('buildRequestMenuItems includes open-in-tab for GET paths and Clear older when index > 0', () => {
    const items = buildRequestMenuItems(makeRecord(), {
        index: 1,
        totalCount: 2,
        olderIds: ['req-1'],
        isGetMethod: true,
        isSeen: false,
        copyMarkdown: () => {},
        copyAi: () => {},
        copyUrl: () => {},
        copyCliCommand: () => {},
        openUrl: () => {},
        markRead: () => {},
        clearOne: () => {},
        clearOlder: () => {},
        clearAll: () => {}
    });

    const labels = items.map((i) => (i === 'separator' ? '---' : i.label));
    assert.ok(labels.includes('Open URL in a new tab'));
    assert.ok(labels.includes('Mark as read'));
    assert.ok(labels.includes('Clear older requests'));
    assert.ok(labels.includes('Clear all'));
});

test('buildTabMenuItems omits pin option for home/settings and formats recording pause/resume', () => {
    const homeLabels = buildTabMenuItems('home', {
        pinnedTab: null,
        isRecording: false,
        isMuted: false,
        tabLabel: undefined,
        onTogglePinned: () => {},
        onToggleMute: () => {},
        onOpenSettings: () => {}
    }).map((i) => (i === 'separator' ? '---' : i.label));
    assert.deepEqual(homeLabels, ['Visible tabs settings…']);

    const queryLabels = buildTabMenuItems('queries', {
        pinnedTab: 'queries',
        isRecording: true,
        isMuted: true,
        tabLabel: 'Queries',
        onTogglePinned: () => {},
        onToggleMute: () => {},
        onOpenSettings: () => {}
    }).map((i) => (i === 'separator' ? '---' : i.label));
    assert.deepEqual(queryLabels, ['Unpin default tab', 'Resume Queries', 'Visible tabs settings…']);
});

test('resolveHiddenTabTarget routes cache, inspect sub-tabs, and direct tabs cleanly', () => {
    assert.deepEqual(resolveHiddenTabTarget('cache'), {
        peekedTab: 'cache',
        activeTab: 'queries',
        queriesSubTab: 'cache'
    });
    assert.deepEqual(resolveHiddenTabTarget('auth'), {
        peekedTab: 'auth',
        activeTab: 'inspect',
        inspectSubTab: 'auth'
    });
    assert.deepEqual(resolveHiddenTabTarget('brain'), {
        peekedTab: 'brain',
        activeTab: 'brain'
    });
    assert.deepEqual(resolveHiddenTabTarget('logs'), {
        peekedTab: 'logs',
        activeTab: 'logs'
    });
});
