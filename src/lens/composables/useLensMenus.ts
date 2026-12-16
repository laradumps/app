import { computed, ref, type ComputedRef, type Ref } from 'vue';
import type { RequestRecord } from '../request-tree';
import { hiddenTabsWithCounts, type HideableTab, type LensSettings } from '../settings.ts';

export type LensMenuItem = { label: string; run: () => void; danger?: boolean } | 'separator';

export function buildRequestMenuItems(
    record: RequestRecord,
    opts: {
        index: number;
        totalCount: number;
        olderIds: string[];
        isGetMethod: boolean;
        isSeen: boolean;
        copyMarkdown: () => void;
        copyAi: () => void;
        copyUrl: () => void;
        copyCliCommand: () => void;
        openUrl: () => void;
        markRead: (read: boolean) => void;
        clearOne: () => void;
        clearOlder: (ids: string[]) => void;
        clearAll: () => void;
    }
): LensMenuItem[] {
    return [
        { label: 'Copy as Markdown', run: opts.copyMarkdown },
        { label: 'Copy for AI', run: opts.copyAi },
        { label: 'Copy URL', run: opts.copyUrl },
        { label: 'Copy lens:queries command', run: opts.copyCliCommand },
        ...(opts.isGetMethod && record.path.startsWith('/')
            ? [{ label: 'Open URL in a new tab', run: opts.openUrl }]
            : []),
        'separator',
        opts.isSeen
            ? { label: 'Mark as unread', run: () => opts.markRead(false) }
            : { label: 'Mark as read', run: () => opts.markRead(true) },
        'separator',
        { label: 'Clear this request', run: opts.clearOne },
        ...(opts.index > 0
            ? [
                  {
                      label: 'Clear older requests',
                      run: () => opts.clearOlder(opts.olderIds)
                  }
              ]
            : []),
        { label: 'Clear all', run: opts.clearAll, danger: true }
    ];
}

export function buildTabMenuItems(
    tab: string,
    opts: {
        pinnedTab: string | null;
        isRecording: boolean;
        isMuted: boolean;
        tabLabel: string | undefined;
        onTogglePinned: () => void;
        onToggleMute: () => void;
        onOpenSettings: () => void;
    }
): LensMenuItem[] {
    const items: LensMenuItem[] = [];
    if (tab !== 'home' && tab !== 'settings') {
        items.push({
            label: opts.pinnedTab === tab ? 'Unpin default tab' : 'Open this tab by default on load',
            run: opts.onTogglePinned
        });
    }
    if (opts.isRecording) {
        items.push({
            label: `${opts.isMuted ? 'Resume' : 'Pause'} ${opts.tabLabel}`,
            run: opts.onToggleMute
        });
    }
    items.push({ label: 'Visible tabs settings…', run: opts.onOpenSettings });
    return items;
}

export function resolveHiddenTabTarget(id: HideableTab): {
    peekedTab: HideableTab;
    activeTab: string;
    queriesSubTab?: string;
    inspectSubTab?: string;
} {
    if (id === 'cache') {
        return { peekedTab: id, activeTab: 'queries', queriesSubTab: 'cache' };
    }
    if (id === 'auth' || id === 'artisan' || id === 'brain') {
        return { peekedTab: id, activeTab: 'inspect', inspectSubTab: id };
    }
    return { peekedTab: id, activeTab: id };
}

export function useLensMenus(opts: {
    requests: Ref<RequestRecord[]>;
    seen: Ref<Set<string>>;
    settings: Ref<LensSettings>;
    peekedTab: Ref<HideableTab | null>;
    activeTab: Ref<string>;
    queriesSubTab: Ref<string>;
    inspectSubTab: Ref<string>;
    mutedTabs: Ref<Set<string>>;
    tabLabels: Record<string, string>;
    selectedRecord: ComputedRef<RequestRecord | null>;
    lensPaused: Ref<boolean>;
    theme: Ref<'dark' | 'light'>;
    inTab: boolean;
    pageModal: Ref<boolean>;
    pinned: Ref<boolean>;
    wide: Ref<boolean>;
    lowDrawer: ComputedRef<boolean>;
    panelOpen: Ref<boolean>;
    isGetMethod: (r: RequestRecord) => boolean;
    isRecordingTab: (tab: string) => tab is HideableTab;
    requestMarkdown: (r: RequestRecord) => string;
    requestUrl: (r: RequestRecord) => string;
    copy: (text: string) => void;
    copyForAi: (id: string) => Promise<string>;
    announce: (label: Promise<string>) => Promise<void>;
    markRead: (ids: string[], read?: boolean) => void;
    clearRequests: (ids: string[], everything?: boolean) => void;
    clearAll: () => void;
    getHiddenTabCounts: () => Partial<Record<HideableTab, number>>;
    selectTab: (tab: any) => void;
    togglePinnedTab: (tab: string) => void;
    toggleMute: (tab: string) => void;
    togglePause: () => void;
    toggleTheme: () => void;
    togglePin: () => void;
    onExpand: () => void;
}) {
    const menu = ref<{ x: number; y: number; items: LensMenuItem[] } | null>(null);

    const requestItems = (r: RequestRecord): LensMenuItem[] => {
        const index = opts.requests.value.findIndex((x) => x.id === r.id);
        return buildRequestMenuItems(r, {
            index,
            totalCount: opts.requests.value.length,
            olderIds: index > 0 ? opts.requests.value.slice(0, index).map((x) => x.id) : [],
            isGetMethod: opts.isGetMethod(r),
            isSeen: opts.seen.value.has(r.id),
            copyMarkdown: () => opts.copy(opts.requestMarkdown(r)),
            copyAi: () => opts.announce(opts.copyForAi(r.id)),
            copyUrl: () => opts.copy(opts.requestUrl(r)),
            copyCliCommand: () => opts.copy(`php artisan lens:queries ${r.id}`),
            openUrl: () => window.open(opts.requestUrl(r), '_blank', 'noopener'),
            markRead: (read) => opts.markRead([r.id], read),
            clearOne: () => opts.clearRequests([r.id]),
            clearOlder: (ids) => opts.clearRequests(ids),
            clearAll: opts.clearAll
        });
    };

    const openRequestMenu = (id: string, x: number, y: number) => {
        const r = opts.requests.value.find((x) => x.id === id);
        if (r) menu.value = { x, y, items: requestItems(r) };
    };

    const hiddenTabsWithData = computed(() =>
        hiddenTabsWithCounts(opts.settings.value.hiddenTabs, opts.getHiddenTabCounts(), opts.peekedTab.value)
    );

    const hiddenTabsTooltip = computed(() =>
        hiddenTabsWithData.value.map((t) => `${t.label} (${t.count})`).join(', ')
    );

    const openHiddenTab = (id: HideableTab) => {
        const target = resolveHiddenTabTarget(id);
        opts.peekedTab.value = target.peekedTab;
        opts.activeTab.value = target.activeTab;
        if (target.queriesSubTab !== undefined) opts.queriesSubTab.value = target.queriesSubTab;
        if (target.inspectSubTab !== undefined) opts.inspectSubTab.value = target.inspectSubTab;
    };

    const openHiddenTabsMenu = (e: MouseEvent) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        menu.value = {
            x: rect.left,
            y: rect.bottom + 4,
            items: [
                ...hiddenTabsWithData.value.map((t) => ({
                    label: `${t.label} (${t.count})`,
                    run: () => openHiddenTab(t.id)
                })),
                'separator',
                { label: 'Visible tabs settings…', run: () => opts.selectTab('settings') }
            ]
        };
    };

    const openTabMenu = (e: MouseEvent, tab: string) => {
        const recording = opts.isRecordingTab(tab);
        menu.value = {
            x: e.clientX,
            y: e.clientY,
            items: buildTabMenuItems(tab, {
                pinnedTab: opts.settings.value.pinnedTab,
                isRecording: recording,
                isMuted: opts.mutedTabs.value.has(tab),
                tabLabel: opts.tabLabels[tab],
                onTogglePinned: () => opts.togglePinnedTab(tab),
                onToggleMute: () => opts.toggleMute(tab),
                onOpenSettings: () => opts.selectTab('settings')
            })
        };
    };

    const openMoreMenu = (e: MouseEvent) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const items: LensMenuItem[] = [];
        if (opts.selectedRecord.value) {
            const record = opts.selectedRecord.value;
            items.push(
                { label: 'Copy summary as Markdown', run: () => opts.copy(opts.requestMarkdown(record)) },
                { label: 'Copy for AI', run: () => opts.announce(opts.copyForAi(record.id)) },
                { label: 'Copy artisan lens:queries', run: () => opts.copy(`php artisan lens:queries ${record.id}`) },
                'separator'
            );
        }
        if (opts.isRecordingTab(opts.activeTab.value)) {
            const tab = opts.activeTab.value;
            items.push({
                label: `${opts.mutedTabs.value.has(tab) ? 'Resume' : 'Pause'} ${opts.tabLabels[tab]}`,
                run: () => opts.toggleMute(tab)
            });
        }
        items.push(
            {
                label: opts.lensPaused.value ? 'Resume Lens in this browser' : 'Pause Lens in this browser',
                run: opts.togglePause
            },
            {
                label: opts.theme.value === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
                run: opts.toggleTheme
            }
        );
        if (!opts.inTab && !opts.pageModal.value) {
            items.push({ label: opts.pinned.value ? 'Float over page' : 'Dock below page', run: opts.togglePin });
        }
        if (opts.wide.value && !opts.lowDrawer.value) {
            items.push({
                label: opts.panelOpen.value ? 'Hide requests list' : 'Show requests list',
                run: () => (opts.panelOpen.value = !opts.panelOpen.value)
            });
        }
        if (!opts.inTab) items.push({ label: 'Open in a new tab', run: opts.onExpand });
        if (opts.requests.value.length > 0) {
            items.push('separator', { label: 'Clear all requests', run: opts.clearAll, danger: true });
        }
        menu.value = { x: rect.right - 220, y: rect.bottom + 4, items };
    };

    const openBodyMenu = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (
            target.closest('a, input, textarea, select, [contenteditable="true"]') ||
            String(window.getSelection() ?? '').trim()
        )
            return;
        e.preventDefault();
        const tab = opts.activeTab.value;
        const items: LensMenuItem[] = [];
        if (opts.isRecordingTab(tab))
            items.push({
                label: `${opts.mutedTabs.value.has(tab) ? 'Resume' : 'Pause'} ${opts.tabLabels[tab]}`,
                run: () => opts.toggleMute(tab)
            });
        items.push({
            label: opts.lensPaused.value ? 'Resume Lens in this browser' : 'Pause Lens in this browser',
            run: opts.togglePause
        });
        if (opts.selectedRecord.value) items.push('separator', ...requestItems(opts.selectedRecord.value));
        else items.push('separator', { label: 'Clear all', run: opts.clearAll, danger: true });
        menu.value = { x: e.clientX, y: e.clientY, items };
    };

    return {
        menu,
        requestItems,
        openRequestMenu,
        hiddenTabsWithData,
        hiddenTabsTooltip,
        openHiddenTab,
        openHiddenTabsMenu,
        openTabMenu,
        openMoreMenu,
        openBodyMenu
    };
}
