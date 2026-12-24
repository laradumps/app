<script lang="ts">
import type { LivewireEntry } from './livewire-collector';
import type { InertiaEntry } from './inertia-collector';

let onAjax: (requestId: string) => void = () => {};
let onLivewire: (entry: LivewireEntry) => void = () => {};
let onInertia: (entry: InertiaEntry) => void = () => {};

export const notifyAjax = (requestId: string) => onAjax(requestId);
export const notifyLivewire = (entry: LivewireEntry) => onLivewire(entry);
export const notifyInertia = (entry: InertiaEntry) => onInertia(entry);
</script>

<script setup lang="ts">
import {
    ref,
    reactive,
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    provide,
    inject,
    watch,
    watchEffect,
    type Ref
} from 'vue';
import type { RequestRecord } from './request-tree';
import RequestPicker from './RequestPicker.vue';
import { setSlowQueryMs, slowQueryMs } from './query-stats';
import RequestList, { methodOf, SCOPES, type RequestScope } from './RequestList.vue';
import QueriesTab from './tabs/QueriesTab.vue';
import AuthFlagsTab from './tabs/AuthFlagsTab.vue';
import CacheTab from './tabs/CacheTab.vue';
import ArtisanTab from './tabs/ArtisanTab.vue';
import ContextMenu from './ContextMenu.vue';
import BaselineControl from './BaselineControl.vue';
import UpdateNotice from './UpdateNotice.vue';
import CompareTab from './tabs/CompareTab.vue';
import TimelineTab from './tabs/TimelineTab.vue';
import ProfilerTab from './tabs/ProfilerTab.vue';
import HistoryTab from './tabs/HistoryTab.vue';
import LivewireTab, { type LivewireRow } from './tabs/LivewireTab.vue';
import InertiaTab from './tabs/InertiaTab.vue';
import HomeTab from './tabs/HomeTab.vue';
import DynamicScreenTab from './tabs/DynamicScreenTab.vue';
import { buildSpans } from './spans';
import { profileOf } from './profile';
import LogsTab from './tabs/LogsTab.vue';
import { mailBadgeCount } from './mail-badge';
import JobsTab from './tabs/JobsTab.vue';
import HttpTab from './tabs/HttpTab.vue';
import { logTime, type DataTab } from './records';
import { artisanRows, cacheRows, gateRows, screensOf } from './recorded-rows';
import JobCard from './JobCard.vue';
import SubTabs from './SubTabs.vue';
import { TAB_ICONS } from './tab-icons';
import SettingsTab from './tabs/SettingsTab.vue';
import {
    HIDEABLE_TAB_LABELS,
    hiddenTabsWithCounts,
    readSettings,
    writeSettings,
    type HideableTab
} from './settings';
import { useLensConfig } from './composables/useLensConfig';
import { useLensTheme } from './composables/useLensTheme';
import { useLensPolling } from './composables/useLensPolling';
import { useLensResize } from './composables/useLensResize';
import { useLensBaselines } from './composables/useLensBaselines';
import { useLensRecords } from './composables/useLensRecords';
import { useLensMenus } from './composables/useLensMenus';
import { queryStatsOf } from './query-stats';
import { LENS_SVG } from './icon';
import { screenIcon } from './screen-icons';
import EmptyState from '@ui/components/EmptyState.vue';
import { useLiveApply } from '@ui/live-apply';
import { usePayloadStore } from '@ui/stores/payload';
import { useQueriesPayloadStore } from './stores/queries';
import { useLivewireStore } from './stores/livewire';
import { useInertiaStore } from './stores/inertia';
import type { LensBoot } from './loader';
import { createLensApi } from './lens-api';
import { keyTarget } from '@ui/utils/keyTarget';
import { useClearedIds, useLensPause, useReadState } from './request-state';
import { useRecordData } from './record-data';
import type { Payload } from '@ui/types/Payload';
import BrainView from './components/BrainView.vue';
import LensDumps from './components/LensDumps.vue';
import MailView from './components/MailView.vue';
import type { BrainWorkflow } from './stores/brains';
import { pairHttpCalls } from './http-calls';
import { watchPageModal } from './page-modal';
import { aiContext, copiedLabel, safePath, type AiItem } from './ai-context';
import { itemsInView, offPageIdsOf, pageRequestsOf, withPastRequest } from './past-requests';
import {
    BAR_HEIGHT,
    clampInitialDrawerHeight,
    clampPanel,
    PANEL_WIDTH,
    readStoredState,
    useLensPersistence
} from './composables/useLensPersistence';

const props = withDefaults(
    defineProps<{
        boot: LensBoot;
        host?: 'drawer' | 'tab';
    }>(),
    { host: 'drawer' }
);

const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'expand'): void;
}>();

const inTab = props.host === 'tab';
const documentRequest = window.__laradumpsLens?.documentRequest ?? props.boot.request;
const away = () => !inTab && document.hidden;
const closed = () => !inTab && !window.__laradumpsLens?.isOpen;
const parked: Array<() => void> = [];
const park = (run: () => void) => {
    parked.push(run);
    if (parked.length > 400) parked.shift();
};

const payloadStore = usePayloadStore();
const queriesStore = useQueriesPayloadStore();
const livewireStore = useLivewireStore();
const inertiaStore = useInertiaStore();
const liveApply = useLiveApply({
    handlers: {
        queries: (content) => queriesStore.add(content)
    },
    tabs: { queries: [queriesStore] }
});

const {
    brainStore,
    brainRuns,
    logs,
    mails,
    jobs,
    httpPayloads,
    keep,
    waitingJobRequests,
    applyJobUpdates,
    drop: dropRecordData
} = useRecordData();

const { pollSoon, stopPolling } = useLensPolling({
    waitingCount: () => waitingJobRequests().length,
    isActive: () => !away() && (inTab || Boolean(window.__laradumpsLens?.isOpen)),
    onTick: () => fetchRecords(cursor.value)
});

const api = createLensApi(props.boot);
const { explainUrl } = api;

const TABS = [
    'home',
    'timeline',
    'profiler',
    'logs',
    'queries',
    'jobs',
    'mail',
    'brain',
    'http',
    'livewire',
    'inertia',
    'cache',
    'artisan',
    'auth',
    'compare',
    'history',
    'dumps',
    'settings'
] as const;

const savedState = readStoredState();

const settings = ref(readSettings());
watch(settings, writeSettings);
const {
    plugins,
    legacyLivewireOn,
    livewireOn,
    inertiaOn,
    configDiff,
    configFixing,
    configFixed,
    configDiffCount,
    configDiffTitle,
    syncConfig,
    observers,
    observerBusy,
    observerNotice,
    observerError,
    store,
    storeError,
    setStoreLimit,
    toggleYamlObserver
} = useLensConfig(api);
const peekedTab = ref<HideableTab | null>(null);
const hiddenTabs = computed(
    () =>
        new Set<string>([
            ...settings.value.hiddenTabs,
            ...(livewireOn.value ? [] : ['livewire']),
            ...(inertiaOn.value ? [] : ['inertia'])
        ])
);
const effectiveHiddenTabs = computed(() => {
    const next = new Set<string>(hiddenTabs.value);
    if (
        peekedTab.value &&
        (peekedTab.value !== 'livewire' || livewireOn.value) &&
        (peekedTab.value !== 'inertia' || inertiaOn.value)
    )
        next.delete(peekedTab.value);
    return next;
});
const navTabs = computed(() => {
    const hidden = effectiveHiddenTabs.value;
    const fixed = ['home', 'timeline', ...(lensProfile.value || observers.value.profiler ? ['profiler'] : []), 'queries', 'logs'].filter(
        (tab) => !hidden.has(tab)
    );
    const after: string[] = [];

    if (livewireOn.value && !hidden.has('livewire')) after.push('livewire');
    if (inertiaOn.value && !hidden.has('inertia')) after.push('inertia');
    if (Object.keys(shownBrains.value).length > 0 && !hidden.has('brain')) after.push('brain');
    if ((shownMails.value.length > 0 || mailScreens.value.length > 0) && !hidden.has('mail')) after.push('mail');
    if (shownJobs.value.length > 0 && !hidden.has('jobs')) after.push('jobs');
    if (shownHttpPayloads.value.length > 0 && !hidden.has('http')) after.push('http');
    if (hasRequestDumps.value && !hidden.has('dumps')) after.push('dumps');
    if (inspectSubTabs.value.length > 0) after.push('inspect');

    for (const s of standaloneScreens.value) {
        if (!hidden.has(`screen:${s.id}`)) after.push(`screen:${s.id}`);
    }

    if (comparison.value !== null && !hidden.has('compare')) after.push('compare');
    if (observers.value.history) after.push('history');

    const pinnedTab = settings.value.pinnedTab;
    if (
        pinnedTab &&
        !fixed.includes(pinnedTab) &&
        !after.includes(pinnedTab) &&
        !hidden.has(pinnedTab) &&
        (pinnedTab !== 'history' || observers.value.history)
    )
        after.push(pinnedTab);

    return [...fixed, ...after];
});

const activeTab = ref<string>(
    settings.value.pinnedTab && !settings.value.hiddenTabs.includes(settings.value.pinnedTab as HideableTab)
        ? settings.value.pinnedTab
        : savedState?.tab &&
            savedState.tab !== 'compare' &&
            savedState.tab !== 'dumps' &&
            TABS.includes(savedState.tab) &&
            !settings.value.hiddenTabs.includes(savedState.tab)
          ? savedState.tab
          : 'home'
);
watch(effectiveHiddenTabs, (hidden) => {
    if (hidden.has(activeTab.value)) activeTab.value = 'home';
});
const toggleHiddenTab = (tab: HideableTab) => {
    if (peekedTab.value === tab) peekedTab.value = null;
    const hidden = settings.value.hiddenTabs;
    settings.value = {
        ...settings.value,
        hiddenTabs: hidden.includes(tab) ? hidden.filter((t) => t !== tab) : [...hidden, tab]
    };
};
const isRecordingTab = (tab: string): tab is HideableTab => tab in TAB_LABELS;

const panelWidth = ref<number>(clampPanel(Number(savedState?.panelWidth) || PANEL_WIDTH));
const panelOpen = ref<boolean>(savedState?.panelOpen !== false);
const requestScope = ref<RequestScope>(SCOPES.find((s) => s.key === savedState?.scope)?.key ?? 'http');
const wideQuery = window.matchMedia('(min-width: 1100px)');
const wide = ref(wideQuery.matches);
const onWide = () => (wide.value = wideQuery.matches);
wideQuery.addEventListener('change', onWide);
const showPanel = computed(() => wide.value && panelOpen.value);

const drawerHeight = ref<number>(clampInitialDrawerHeight(savedState?.height, window.innerHeight, BAR_HEIGHT));

// Pinned pushes the page up instead of covering it, like Debugbar.
const pinned = ref<boolean>(!inTab && savedState?.pinned === true);
const followLatest = ref(true);
const collapsed = ref<boolean>(savedState?.collapsed === true);
// Pinned to the bottom, the panel can fold down to its header, like Debugbar's bar.
const pageModal = ref(false);
const modalPeek = ref(false);
const modalFold = computed(() => !inTab && pageModal.value && !modalPeek.value);
const barOnly = computed(() => (pinned.value && collapsed.value) || modalFold.value);
const unfold = () => {
    collapsed.value = false;
    if (pageModal.value) modalPeek.value = true;
};
const lowDrawer = computed(() => !inTab && (barOnly.value || drawerHeight.value < BAR_HEIGHT + 160));

const togglePin = () => {
    pinned.value = !pinned.value;
    collapsed.value = pinned.value;
};

const TAB_LABELS: Record<string, string> = HIDEABLE_TAB_LABELS;
const { mutedTabs, toggleMute, saveState } = useLensPersistence({
    inTab,
    activeTab,
    drawerHeight,
    pinned,
    collapsed,
    panelOpen,
    panelWidth,
    requestScope,
    validTabs: TAB_LABELS
});

const togglePinnedTab = (tab: string) => {
    settings.value = { ...settings.value, pinnedTab: settings.value.pinnedTab === tab ? null : tab };
};

const selectTab = (tab: (typeof TABS)[number]) => {
    if (barOnly.value) unfold();
    activeTab.value = tab;
};

const requests = ref<RequestRecord[]>([]);
const loaded = ref(new Set<string>());
const selectedRequestId = ref<string | null>(null);
provide('laradumps.lens.request', selectedRequestId);
const backendIds = reactive(new Set<string>());
const offPageIds = computed(() => offPageIdsOf(requests.value, backendIds));
const onPage = <T extends { request_id?: string | null }>(items: T[]) => itemsInView(items, null, offPageIds.value);
const cursor = ref<string | null>(null);
const isExpired = ref(false);
const pageFull = ref(false);
const pageLimit = ref(false);
const root = ref<HTMLElement | null>(null);

const { themeMode, resolvedPalette, theme, setThemeMode, toggleTheme } = useLensTheme();

// The saved height can outgrow a window made smaller later: clamp in CSS so the panel never leaves the screen.
const barHeight = computed(() => (resolvedPalette.value === 'sixteen' ? 30 : BAR_HEIGHT));
const panelHeight = computed(() => (barOnly.value ? `${barHeight.value}px` : `min(${drawerHeight.value}px, 85vh)`));

// shortcut: overwrites inline padding the host page put on <body>; save and restore it if a site needs that.
const pushPage = () => {
    if (inTab || !document.body) return;
    const style = document.body.style;
    style.paddingBottom = pinned.value ? panelHeight.value : '';
};
watchEffect(pushPage);
const keepPush = new MutationObserver(() => {
    if (
        pinned.value &&
        window.__laradumpsLens?.isOpen &&
        document.body &&
        document.body.style.paddingBottom !== panelHeight.value
    )
        pushPage();
});
if (document.body) {
    keepPush.observe(document.body, { attributes: true, attributeFilter: ['style'] });
} else {
    document.addEventListener(
        'DOMContentLoaded',
        () => {
            if (!document.body) return;
            pushPage();
            keepPush.observe(document.body, { attributes: true, attributeFilter: ['style'] });
        },
        { once: true }
    );
}

// Filter dumps by selected request id
const screenDumps = computed(() => {
    const raw = payloadStore.payload.filter((item: Payload) => item.type !== 'screen');
    if (!selectedRequestId.value) return onPage(raw);
    return raw.filter((item: Payload) => !item.request_id || item.request_id === selectedRequestId.value);
});

const dumpsCount = computed(() => {
    return screenDumps.value.length;
});
const hasRequestDumps = computed(
    () =>
        dumpsCount.value > 0 ||
        (selectedRequestId.value ? (tabCounts.value[selectedRequestId.value]?.dumps ?? 0) > 0 : false)
);
watch(hasRequestDumps, (has) => {
    if (!has && activeTab.value === 'dumps') activeTab.value = 'home';
});

const tabCounts = computed(() => {
    const counts: Record<string, Partial<Record<DataTab, number>>> = {};
    const add = (requestId: string | null | undefined, tab: DataTab, by = 1) => {
        if (!requestId || by < 1) return;
        const row = (counts[requestId] ??= {});
        row[tab] = (row[tab] ?? 0) + by;
    };
    for (const item of payloadStore.payload) if (item.type !== 'screen') add(item.request_id, 'dumps');
    for (const q of queriesStore.payload) if (q.queries && !q.queries.transaction) add(q.request_id, 'queries');
    for (const lw of livewireStore.requests) add(lw.request_id, 'livewire', lw.components.length);
    for (const visit of inertiaStore.visits) add(visit.request, 'inertia');
    for (const l of logs.value) add(l.request_id, 'logs');
    for (const j of jobs.value) add(j.request_id, 'jobs');
    for (const m of mails.value) add(m.request_id, 'mail');
    for (const h of pairHttpCalls(httpPayloads.value)) add(h.requestId, 'http');
    for (const requestId of Object.values(brainRuns.value)) add(requestId, 'brain');
    for (const r of requests.value) {
        if (loaded.value.has(r.id)) continue;
        for (const tab of DATA_TABS) add(r.id, tab as DataTab, r.summary?.counts?.[tab] ?? 0);
    }
    return counts;
});
const hasScreenData = (r: RequestRecord) =>
    Object.entries(r.summary?.counts ?? {}).some(
        ([key, n]) => key.startsWith('screen:') && key !== 'screen:request' && Number(n) > 0
    );
const withData = computed(
    () => new Set([...Object.keys(tabCounts.value), ...requests.value.filter(hasScreenData).map((r) => r.id)])
);
// Requests with nothing to show are noise: only the selected one stays regardless.
const shownRequests = computed(() =>
    requests.value.filter((r) => r.id === selectedRequestId.value || r.kind === 'test' || withData.value.has(r.id))
);

const forRequest = <T extends { request_id: string }>(items: T[]) =>
    itemsInView(items, selectedRequestId.value, offPageIds.value);
const shownLogs = computed(() => forRequest(logs.value));
const queryStats = computed(() => queryStatsOf(forRequest(queriesStore.payload)));

const selectedQueries = computed(() =>
    forRequest(queriesStore.payload).filter((q: Payload) => q.queries && !q.queries.transaction)
);

const nPlusOneRequests = computed(() => {
    const queriesByRequest = new Map<string, Payload[]>();
    for (const q of queriesStore.payload) {
        const list = queriesByRequest.get(q.request_id) ?? [];
        list.push(q);
        queriesByRequest.set(q.request_id, list);
    }
    const flagged = [...queriesByRequest].filter(([, items]) => queryStatsOf(items).nPlusOne > 0).map(([id]) => id);
    for (const r of requests.value) if (!loaded.value.has(r.id) && (r.summary?.n_plus_one ?? 0) > 0) flagged.push(r.id);
    return new Set(flagged);
});

const durationLabel = computed(() => {
    const ms = selectedRecord.value?.duration_ms;
    if (ms === undefined) return '';
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms.toFixed(2)}ms`;
});

const shownGates = computed(() => gateRows(selectedRecord.value));
const shownCache = computed(() => cacheRows(selectedRecord.value));
const shownArtisan = computed(() => artisanRows(selectedRecord.value));

const dynamicScreens = computed(() => screensOf(selectedRecord.value));
const queriesScreens = computed(() => dynamicScreens.value.filter((s) => s.group === 'queries'));
const mailScreens = computed(() => dynamicScreens.value.filter((s) => s.group === 'mail'));
const standaloneScreens = computed(() => dynamicScreens.value.filter((s) => s.group === 'standalone'));
const inspectScreens = computed(() =>
    dynamicScreens.value.filter((s) => s.group !== 'queries' && s.group !== 'mail' && s.group !== 'standalone')
);

const queriesSubTab = ref<string>('sql');
const queriesSubTabs = computed(() => [
    { id: 'sql', label: 'SQL', count: queryStats.value.count || null },
    ...queriesScreens.value.map((s) => ({ id: `screen:${s.id}`, label: s.label, count: s.count || null })),
    ...(shownCache.value.length > 0 && !effectiveHiddenTabs.value.has('cache')
        ? [{ id: 'cache', label: 'Cache', count: shownCache.value.length }]
        : [])
]);
const activeQueriesSubTab = computed(() =>
    queriesSubTabs.value.some((t) => t.id === queriesSubTab.value) ? queriesSubTab.value : 'sql'
);

const mailSubTab = ref<string>('emails');
const mailSubTabs = computed(() => [
    ...(shownMails.value.length > 0 || mailScreens.value.length === 0
        ? [{ id: 'emails', label: 'Emails', count: shownMails.value.length || null }]
        : []),
    ...mailScreens.value.map((s) => ({ id: `screen:${s.id}`, label: s.label, count: s.count || null }))
]);
const activeMailSubTab = computed(() =>
    mailSubTabs.value.some((t) => t.id === mailSubTab.value) ? mailSubTab.value : (mailSubTabs.value[0]?.id ?? 'emails')
);

const inspectSubTab = ref<string>('');
const inspectSubTabs = computed(() => {
    const list: { id: string; label: string; count: number | null }[] = [];
    for (const s of inspectScreens.value) {
        list.push({ id: `screen:${s.id}`, label: s.label, count: s.count || null });
    }
    if (
        !effectiveHiddenTabs.value.has('auth') &&
        (shownGates.value.length > 0 || selectedRecord.value?.auth || selectedRecord.value?.flags?.length)
    )
        list.push({ id: 'auth', label: 'Auth', count: shownGates.value.length || null });
    if (!effectiveHiddenTabs.value.has('artisan') && shownArtisan.value.length > 0)
        list.push({ id: 'artisan', label: 'Artisan', count: shownArtisan.value.length });
    return list;
});
const activeInspectSubTab = computed(() =>
    inspectSubTabs.value.some((t) => t.id === inspectSubTab.value)
        ? inspectSubTab.value
        : (inspectSubTabs.value[0]?.id ?? '')
);

const activeDynamicScreen = computed(() => {
    if (activeTab.value === 'queries' && activeQueriesSubTab.value.startsWith('screen:')) {
        return queriesScreens.value.find((s) => `screen:${s.id}` === activeQueriesSubTab.value) ?? null;
    }
    if (activeTab.value === 'mail' && activeMailSubTab.value.startsWith('screen:')) {
        return mailScreens.value.find((s) => `screen:${s.id}` === activeMailSubTab.value) ?? null;
    }
    if (activeTab.value === 'inspect' && activeInspectSubTab.value.startsWith('screen:')) {
        return inspectScreens.value.find((s) => `screen:${s.id}` === activeInspectSubTab.value) ?? null;
    }
    if (activeTab.value.startsWith('screen:')) {
        return standaloneScreens.value.find((s) => `screen:${s.id}` === activeTab.value) ?? null;
    }
    return null;
});

const timelineSpans = computed(() => buildSpans(selectedRecord.value, slowQueryMs.value));
const lensProfile = computed(() => profileOf(selectedRecord.value?.payloads));
const gotoTab = (tab: string) => {
    if (tab === 'inspect' || (TABS as readonly string[]).includes(tab)) activeTab.value = tab;
};

const tabIcon = (tab: string): string | null => {
    if (TAB_ICONS[tab]) return TAB_ICONS[tab];
    if (tab.startsWith('screen:')) {
        const screen = dynamicScreens.value.find((s) => `screen:${s.id}` === tab);
        return screenIcon(screen?.icon);
    }
    return null;
};

const tabLabel = (tab: string) => {
    if (tab === 'home') return 'Home';
    if (tab === 'timeline') return 'Timeline';
    if (tab === 'compare') return 'Compare';
    if (tab === 'history') return 'History';
    if (tab === 'inspect') return 'Inspect';
    if (tab.startsWith('screen:'))
        return standaloneScreens.value.find((s) => `screen:${s.id}` === tab)?.label ?? tab.slice(7);
    return TAB_LABELS[tab];
};
const tabCount = (tab: string): number | null => {
    if (tab.startsWith('screen:')) {
        return standaloneScreens.value.find((s) => `screen:${s.id}` === tab)?.count ?? null;
    }
    if (tab === 'timeline') return timelineSpans.value.length || null;
    if (tab === 'profiler') return lensProfile.value?.entries.length || null;
    if (tab === 'inspect') {
        return (
            inspectSubTabs.value
                .filter((item) => !item.id.startsWith('screen:'))
                .reduce((total, item) => total + (item.count ?? 0), 0) || null
        );
    }
    if (tab === 'mail') {
        return mailBadgeCount(shownMails.value.length, mailScreens.value) || null;
    }
    return (
        {
            queries: queryStats.value.count,
            livewire: livewireCount.value,
            inertia: shownInertia.value.length,
            dumps: dumpsCount.value,
            logs: shownLogs.value.length,
            jobs: shownJobs.value.length,
            http: shownHttpCallsCount.value,
            brain: Object.keys(shownBrains.value).length,
            cache: shownCache.value.length || null,
            artisan: shownArtisan.value.length || null,
            auth: shownGates.value.length || null
        }[tab] ?? null
    );
};
const emptyTab = computed(
    () =>
        (DATA_TABS.includes(activeTab.value) &&
            tabCount(activeTab.value) === 0 &&
            !(activeTab.value === 'queries' && jobQueryGroups.value.length) &&
            !(activeTab.value === 'livewire' && document.querySelector('[wire\\:id]')) &&
            !(activeTab.value === 'inertia' && inertiaStore.visits.length)) ||
        (activeTab.value === 'compare' && !comparison.value)
);
const queryOverflow = computed(() => {
    const summary = selectedRecord.value?.summary;
    return { count: summary?.overflow?.queries ?? 0, ms: summary?.overflow_query_ms ?? 0 };
});
const tabOverflow = computed(() => selectedRecord.value?.summary?.overflow?.[activeTab.value] ?? 0);
const tabLimit = computed(() => selectedRecord.value?.summary?.limit ?? 50);
const openTab = (tab: (typeof TABS)[number]) => {
    activeTab.value = tab;
};

const selectedRecord = computed(() => requests.value.find((r) => r.id === selectedRequestId.value) ?? null);
const lensUrl = api.url;
const lensJson = api.json;
const {
    loadBaselines,
    selectedKey,
    selectedBaseline,
    comparison,
    saveBaseline,
    renameBaseline,
    removeBaseline,
    copyComparison
} = useLensBaselines({
    selectedRecord,
    loaded,
    queriesForSelected: () => forRequest(queriesStore.payload),
    activeTab,
    lensJson
});
const selectedJob = computed(() =>
    selectedRecord.value?.kind === 'job'
        ? (jobs.value.find((j) => j.record_id === selectedRecord.value!.id) ?? null)
        : null
);
const jobQueryGroups = computed(() => {
    const selected = selectedRequestId.value;
    if (!selected) return [];
    return requests.value
        .filter((r) => r.kind === 'job' && r.parent === selected)
        .map((job) => ({
            job,
            queries: queriesStore.payload
                .filter((q) => q.request_id === job.id && q.queries && !q.queries.transaction)
                .map((q) => ({
                    id: q.id,
                    sql: String(q.queries.query?.sql ?? ''),
                    ms: Number(q.queries.query?.time) || 0
                }))
        }))
        .filter((g) => g.queries.length);
});
const pageRequests = computed(() => pageRequestsOf(requests.value, backendIds));
const pageLogs = computed(() => onPage(logs.value));
const pageJobs = computed(() => onPage(jobs.value));
const pageQueryStats = computed(() => queryStatsOf(onPage(queriesStore.payload)));
const pageQueryTimes = computed(() =>
    onPage(queriesStore.payload)
        .filter((q) => q.queries && !q.queries.transaction)
        .map((q) => ({
            ms: Number(q.queries?.query?.time) || 0,
            sql: String(q.queries?.query?.sql ?? ''),
            failed: Boolean(q.queries?.failed),
            requestId: q.request_id ?? '',
            id: String(q.id ?? '')
        }))
);
const pageDumpsCount = computed(
    () => onPage(payloadStore.payload).filter((item: Payload) => item.type !== 'screen').length
);
const openAllRequests = (tab: (typeof TABS)[number]) => {
    selectRequest(null);
    openTab(tab);
};
const drillIntoRequest = (id: string) => {
    selectRequest(id, () => openTab('queries'));
};
const focusedQuery = ref<string | null>(null);
const drillIntoQuery = (requestId: string, id: string) => {
    selectRequest(requestId, () => {
        queriesSubTab.value = 'sql';
        focusedQuery.value = id;
        openTab('queries');
    });
};
const shownMails = computed(() => forRequest(mails.value));
const shownHttpPayloads = computed(() => forRequest(httpPayloads.value));
const shownHttpCallsCount = computed(() => pairHttpCalls(shownHttpPayloads.value).length);
const shownBrains = computed(
    () =>
        Object.fromEntries(
            Object.entries(brainStore.brains).filter(([run]) =>
                selectedRequestId.value
                    ? brainRuns.value[run] === selectedRequestId.value
                    : !offPageIds.value.has(brainRuns.value[run])
            )
        ) as Record<string, BrainWorkflow>
);
// A job row in the list is the worker's record; its own entry lives with the request that queued it, so show that too.
const shownJobs = computed(() => {
    const selected = selectedRequestId.value;
    return selected ? jobs.value.filter((j) => j.request_id === selected || j.record_id === selected) : pageJobs.value;
});

const livewireRows = computed<LivewireRow[]>(() =>
    livewireStore.requests
        .flatMap((lw) =>
            lw.components.map((component) => ({
                key: `${lw.id}:${component.id}`,
                request_id: lw.request_id ?? '',
                at: lw.sent_at,
                component
            }))
        )
        .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
);
// A component outlives the request: keep every entry of the components the selected request touched, so later updates land on the same row.
const shownLivewire = computed(() => {
    const selected = selectedRequestId.value;
    if (!selected) return livewireRows.value;
    const known = new Set(requests.value.map((r) => r.id));
    const ids = new Set(
        livewireRows.value
            .filter((r) => r.request_id === selected || (followLatest.value && !known.has(r.request_id)))
            .map((r) => r.component.id)
    );
    return livewireRows.value.filter((r) => ids.has(r.component.id));
});
const livewireCount = computed(() => new Set(shownLivewire.value.map((r) => r.component.id)).size);

const shownInertia = computed(() => {
    const selected = selectedRequestId.value;
    if (!selected) return inertiaStore.visits;
    const known = new Set(requests.value.map((r) => r.id));
    return inertiaStore.visits.filter(
        (v) => v.request === selected || (followLatest.value && (!v.request || !known.has(v.request)))
    );
});

const DATA_TABS: string[] = ['dumps', 'queries', 'livewire', 'inertia', 'logs', 'jobs', 'mail', 'brain', 'http'];
const NAV_KINDS = ['page', 'redirect', 'inertia'];
// Jobs finish in the queue worker on their own time; only what the browser did moves the selection.
const BACKGROUND_KINDS: RequestRecord['kind'][] = ['job', 'command', 'schedule', 'test'];
const isBackground = (r: RequestRecord) => backendIds.has(r.id) || BACKGROUND_KINDS.includes(r.kind);
const scopeCounts = computed(() => {
    const background = shownRequests.value.filter(isBackground).length;
    return { http: shownRequests.value.length - background, background, all: shownRequests.value.length };
});
const listedRequests = computed(() =>
    requestScope.value === 'all'
        ? shownRequests.value
        : shownRequests.value.filter(
              (r) => r.id === selectedRequestId.value || isBackground(r) === (requestScope.value === 'background')
          )
);
const newestRequestId = () => {
    const list = shownRequests.value.filter((r) => r.kind !== 'job' && !backendIds.has(r.id));
    const tab = activeTab.value;
    if (DATA_TABS.includes(tab)) {
        for (let i = list.length - 1; i >= 0; i--) {
            if (tabCounts.value[list[i].id]?.[tab as DataTab]) return list[i].id;
        }
    }
    const pages = list.filter((r) => NAV_KINDS.includes(r.kind));
    return (pages.length ? pages : list).at(-1)?.id ?? null;
};
const canFollow = (newest: string | null) => {
    if (!followLatest.value || !newest || selectedRequestId.value === null || newest === selectedRequestId.value)
        return false;
    if (DATA_TABS.includes(activeTab.value)) return true;
    const ids = shownRequests.value.map((r) => r.id);
    return ids.indexOf(newest) > ids.indexOf(selectedRequestId.value);
};

const showRequest = (id: string | null) => {
    peekedTab.value = null;
    selectedRequestId.value = id;
};

const openPastRequest = (rec: RequestRecord) => {
    requests.value = withPastRequest(requests.value, rec);
    selectRequest(rec.id, () => selectTab('home'));
};

const rootRequests = computed(() => shownRequests.value.filter((r) => r.kind !== 'job'));
const selectRequest = (id: string | null, then?: () => void) =>
    showWhenLoaded(id, () => {
        const roots = rootRequests.value;
        followLatest.value = id === null || id === roots[roots.length - 1]?.id;
        showRequest(id);
        then?.();
    });
const unfollowedAt = ref(0);
watch(followLatest, (following) => {
    if (!following) unfollowedAt.value = rootRequests.value.length;
});
const newSinceUnfollow = computed(() =>
    followLatest.value ? 0 : Math.max(0, rootRequests.value.length - unfollowedAt.value)
);
const goLatest = () => selectRequest(rootRequests.value.at(-1)?.id ?? null);

const fetched = ref(false);
const { seen, unread, markRead } = useReadState(props.boot.page, {
    requests,
    shown: shownRequests,
    selected: selectedRequestId,
    fetched
});
const { cleared, addCleared } = useClearedIds(props.boot.page);
const { lensPaused, togglePause } = useLensPause();

const clearRequests = (ids: string[], everything = false) => {
    const drop = new Set(ids);
    addCleared(ids);
    const keep = (item: { request_id?: string | null }) => (item.request_id ? !drop.has(item.request_id) : !everything);
    requests.value = requests.value.filter((r) => !drop.has(r.id));
    payloadStore.payload = payloadStore.payload.filter(keep);
    queriesStore.payload = queriesStore.payload.filter(keep);
    livewireStore.requests = livewireStore.requests.filter(keep);
    inertiaStore.visits = inertiaStore.visits.filter((v) => keep({ request_id: v.request }));
    dropRecordData(drop, everything);
    if (selectedRequestId.value && drop.has(selectedRequestId.value)) showRequest(newestRequestId());
};
const clearAll = () =>
    clearRequests(
        requests.value.map((r) => r.id),
        true
    );

const copy = (text: string) => navigator.clipboard.writeText(text).catch(() => {});
const requestUrl = (r: RequestRecord) => (r.path.startsWith('/') ? `${location.origin}${r.path}` : r.path);
const requestMarkdown = (r: RequestRecord) => {
    const c = tabCounts.value[r.id] ?? {};
    const parts = Object.entries(c)
        .filter(([, n]) => n)
        .map(([tab, n]) => `${n} ${TAB_LABELS[tab]?.toLowerCase() ?? tab}`);
    return [
        `**${methodOf(r)} ${r.path}** · ${r.status} · ${r.duration_ms.toFixed(1)} ms${nPlusOneRequests.value.has(r.id) ? ' · N+1' : ''}`,
        parts.length ? `- ${parts.join(', ')}` : '',
        `- \`php artisan lens:queries ${r.id}\``
    ]
        .filter(Boolean)
        .join('\n');
};
const notice = ref('');
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
const copyForAi = async (requestId: string, item?: AiItem) => {
    const r = requests.value.find((x) => x.id === requestId);
    if (!r) return 'Request not found';
    const safe = { ...r, path: safePath(r.path) };
    if (item?.livewire) {
        await lensJson('/livewire-state', {
            method: 'POST',
            body: JSON.stringify({ record: r.id, ...item.livewire })
        });
    }
    const text = aiContext(safe, requestMarkdown(safe), item);
    try {
        await navigator.clipboard.writeText(text);
        return copiedLabel(text.length);
    } catch {
        return 'Copy failed';
    }
};
provide('laradumps.lens.copyForAi', copyForAi);
const announce = async (label: Promise<string>) => {
    notice.value = await label;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice.value = ''), 2000);
};

const {
    menu,
    openRequestMenu,
    hiddenTabsWithData,
    hiddenTabsTooltip,
    openHiddenTabsMenu,
    openTabMenu,
    openMoreMenu,
    openBodyMenu
} = useLensMenus({
    requests,
    seen,
    settings,
    peekedTab,
    activeTab,
    queriesSubTab,
    inspectSubTab,
    mutedTabs,
    tabLabels: TAB_LABELS,
    selectedRecord,
    lensPaused,
    theme,
    inTab,
    pageModal,
    pinned,
    wide,
    lowDrawer,
    panelOpen,
    isGetMethod: (r) => methodOf(r) === 'GET',
    isRecordingTab,
    requestMarkdown,
    requestUrl,
    copy,
    copyForAi,
    announce,
    markRead,
    clearRequests,
    clearAll,
    getHiddenTabCounts: () => ({
        dumps: dumpsCount.value,
        queries: queryStats.value.count,
        logs: shownLogs.value.length,
        jobs: shownJobs.value.length,
        mail: tabCount('mail') ?? 0,
        http: shownHttpCallsCount.value,
        livewire: livewireOn.value ? livewireCount.value : 0,
        inertia: inertiaOn.value ? shownInertia.value.length : 0,
        brain: Object.keys(shownBrains.value).length,
        cache: shownCache.value.length,
        artisan: shownArtisan.value.length,
        auth: shownGates.value.length
    }),
    selectTab,
    togglePinnedTab,
    toggleMute,
    togglePause,
    toggleTheme,
    togglePin,
    onExpand: () => emit('expand')
});

const latestWithTab = computed(() => {
    const selected = selectedRequestId.value;
    const tab = activeTab.value;
    if (!selected || !DATA_TABS.includes(tab) || tabCounts.value[selected]?.[tab as DataTab]) return null;
    if (tab === 'jobs' && shownJobs.value.length) return null;
    for (let i = requests.value.length - 1; i >= 0; i--) {
        const r = requests.value[i];
        if (r.id === selected || !tabCounts.value[r.id]?.[tab as DataTab]) continue;
        const label = r.kind === 'job' ? `JOB ${r.path.split('\\').pop() || r.path}` : `${r.method} ${r.path}`;
        return { id: r.id, label, at: Number(r.started_at) || null };
    }
    return null;
});

const openJobRecord = (recordId: string, tab: DataTab) => {
    selectRequest(recordId, () => (activeTab.value = tab));
};

const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = navTabs.value;
    const step = e.key === 'ArrowRight' ? 1 : tabs.length - 1;
    activeTab.value = tabs[(Math.max(0, tabs.indexOf(activeTab.value)) + step) % tabs.length];
    (root.value?.querySelector('[role="tab"][aria-selected="true"]') as HTMLElement | null)?.focus();
};

const reloadPage = () => window.location.reload();
const pageNotice = computed(() => {
    if (isExpired.value) return { text: 'Page data expired. Reload to record new activity.' };
    if (pageLimit.value)
        return { part: 'page-limit', text: 'Recording limit reached for this page. Reload to start fresh.' };
    if (pageFull.value) return { part: 'page-full', text: '2 MB page buffer full. Reload to record newer requests.' };
    return null;
});

const AJAX_TRIES = 3;
let ajaxTimer: ReturnType<typeof setTimeout> | null = null;

const {
    project,
    ready,
    fetchRecords,
    showWhenLoaded
} = useLensRecords({
    bootRequest: props.boot.request,
    inTab,
    tabAlertEnabled: () => Boolean(settings.value.tabAlert),
    requests,
    loaded,
    selectedRequestId,
    cursor,
    isExpired,
    pageFull,
    pageLimit,
    fetched,
    followLatest,
    activeTab,
    cleared,
    backendIds,
    plugins,
    legacyLivewireOn,
    livewireOn,
    inertiaOn,
    observers,
    store,
    configDiff,
    setSlowQueryMs,
    keep,
    liveApply,
    waitingJobRequests,
    applyJobUpdates,
    newestRequestId,
    canFollow,
    showRequest,
    api
});

// Pinned folds down to its bar; floating closes.
const hide = () => {
    if (inTab) return;
    if (pageModal.value && modalPeek.value) modalPeek.value = false;
    else if (pinned.value) collapsed.value = true;
    else emit('close');
};

const toggleBarCollapse = () => {
    if (inTab) return;
    if (pageModal.value) {
        if (barOnly.value) unfold();
        else modalPeek.value = false;
    } else if (pinned.value) {
        collapsed.value = !collapsed.value;
    } else {
        togglePin();
    }
};

const onBarDblClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, select, [role="button"], [role="tab"]')) return;
    toggleBarCollapse();
};

const { isDragging, resizingPanel, onMouseDownResize, onMouseDownPanel, resetPanel } = useLensResize({
    drawerHeight,
    panelWidth,
    barOnly,
    collapsed,
    unfold,
    saveState
});

// Keyboard listener for Escape
const picker = ref<InstanceType<typeof RequestPicker> | null>(null);
const focusFilter = async () => {
    if (barOnly.value) unfold();
    if (wide.value && !lowDrawer.value) {
        panelOpen.value = true;
        await nextTick();
        root.value?.querySelector<HTMLInputElement>('[aria-label="Filter requests"]')?.focus();
    } else {
        picker.value?.openPicker();
    }
};

const onKeyDown = (e: KeyboardEvent) => {
    if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'k' &&
        root.value &&
        e.composedPath().includes(root.value)
    ) {
        e.preventDefault();
        focusFilter();
        return;
    }
    if (
        e.altKey &&
        e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        e.code === 'KeyL' &&
        root.value &&
        e.composedPath().includes(root.value)
    ) {
        e.preventDefault();
        hide();
        return;
    }
    // Only when focus is inside the drawer, so the host page keeps its own Esc.
    if (e.key === 'Escape' && root.value && e.composedPath().includes(root.value)) {
        hide();
    }
};

let missedWhileHidden = false;
const onVisible = () => {
    if (document.hidden || !missedWhileHidden) return;
    missedWhileHidden = false;
    onWindowFocus();
};

// Focus refresh
const onWindowFocus = () => {
    if (closed()) return;
    pollSoon();
    if (cursor.value) {
        fetchRecords(cursor.value);
    } else {
        fetchRecords();
    }
};

const drawerOpen = inject<Ref<boolean>>('lensDrawerOpen', ref(true));
provide<Ref<boolean>>(
    'lensPanelVisible',
    computed(() => drawerOpen.value && !barOnly.value)
);
const modalWatch = inTab
    ? null
    : watchPageModal(
          document.querySelector('laradumps-lens'),
          () => drawerOpen.value,
          (open) => {
              pageModal.value = open;
              if (!open) modalPeek.value = false;
          }
      );
watch(drawerOpen, () => modalWatch?.check());

onMounted(() => {
    Promise.allSettled([fetchRecords(), loadBaselines()]).then(() => (fetched.value = true));
    setTimeout(() => (ready.value = true), 5000);

    keyTarget().addEventListener('keydown', onKeyDown as EventListener);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisible);

    const waiting = new Set<string>();
    let tries = 0;
    const fetchWaiting = async () => {
        ajaxTimer = null;
        if (away() || closed()) {
            missedWhileHidden = away();
            waiting.clear();
            tries = 0;
            return;
        }
        await fetchRecords(cursor.value);
        for (const id of waiting) if (requests.value.some((r) => r.id === id)) waiting.delete(id);
        if (waiting.size === 0 || ++tries >= AJAX_TRIES) {
            waiting.clear();
            tries = 0;
            return;
        }
        ajaxTimer = setTimeout(fetchWaiting, 800);
    };
    const liveLivewire = (entry: LivewireEntry) => {
        if (!entry.request || !cleared.has(entry.request)) livewireStore.live(entry);
    };
    onLivewire = (entry: LivewireEntry) => (closed() ? park(() => liveLivewire(entry)) : liveLivewire(entry));
    if (!inTab) for (const entry of window.__laradumpsLensLivewire ?? []) liveLivewire(entry);
    const liveInertia = (entry: InertiaEntry) => {
        if (!entry.request || !cleared.has(entry.request)) inertiaStore.live(entry);
    };
    onInertia = (entry: InertiaEntry) => (closed() ? park(() => liveInertia(entry)) : liveInertia(entry));
    if (!inTab) for (const entry of window.__laradumpsLensInertia ?? []) liveInertia(entry);
    onAjax = (requestId: string) => {
        if (pageFull.value || closed()) return;
        if (away()) {
            missedWhileHidden = true;
            return;
        }
        waiting.add(requestId);
        ajaxTimer ??= setTimeout(fetchWaiting, 400);
        pollSoon();
    };
    pollSoon();
});

defineExpose({
    refresh: () => {
        // main.ts clears the page padding on close.
        for (const run of parked.splice(0)) run();
        pushPage();
        fetchRecords(cursor.value);
        pollSoon();
    }
});

onUnmounted(() => {
    stopPolling();
    if (ajaxTimer) clearTimeout(ajaxTimer);
    keepPush.disconnect();
    modalWatch?.stop();
    keyTarget().removeEventListener('keydown', onKeyDown as EventListener);
    window.removeEventListener('focus', onWindowFocus);
    document.removeEventListener('visibilitychange', onVisible);
    wideQuery.removeEventListener('change', onWide);
});
</script>

<template>
    <div
        ref="root"
        class="fixed z-[2147483646] flex flex-col bg-base-100 text-base-content text-ld-md border-(--lens-line-strong) shadow-[0_-8px_24px_-8px_rgba(0,0,0,0.22)] font-sans"
        :class="[
            inTab ? 'inset-0 border-t' : 'inset-x-0 bottom-0 border-t',
            lowDrawer ? 'overflow-visible' : 'overflow-clip'
        ]"
        data-lens-skin="clean"
        :data-lens-palette="resolvedPalette"
        :data-lens-sql="settings.queryColors ? undefined : 'plain'"
        :data-lens-loading="ready ? undefined : ''"
        :data-lens-glass="settings.glass && !inTab ? '' : undefined"
        :style="[
            inTab ? { height: '100%' } : barOnly ? {} : { height: panelHeight },
            { '--lens-glass': settings.glass / 100 }
        ]"
        role="region"
        aria-label="LaraDumps Lens"
    >
        <div
            v-if="!inTab"
            class="group absolute inset-x-0 -top-px z-30 h-2 cursor-row-resize select-none"
            data-lens-part="splitter"
            @mousedown="onMouseDownResize"
            @dblclick.stop="toggleBarCollapse"
        >
            <span
                class="absolute inset-x-0 top-0 h-px bg-(--lens-accent) opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden="true"
            ></span>
        </div>

        <header
            class="shrink-0 flex items-stretch flex-nowrap h-9 bg-base-100"
            :class="{ 'border-b border-line': !barOnly }"
            data-lens-part="bar"
            @dblclick="onBarDblClick"
        >
            <button
                type="button"
                class="shrink-0 flex items-center justify-center px-2 sm:px-2.5 border-r border-line font-medium text-base-content/80 hover:text-base-content cursor-pointer"
                data-lens-part="brand"
                :title="inTab ? undefined : 'Collapse to the button'"
                :aria-label="inTab ? 'LaraDumps' : 'Collapse LaraDumps to the button'"
                :disabled="inTab"
                @click="emit('close')"
            >
                <span
                    class="flex w-6 h-6 sm:w-7 sm:h-7 shrink-0"
                    v-html="LENS_SVG"
                ></span>
            </button>

            <nav
                class="flex items-stretch flex-1 min-w-0 overflow-x-auto overflow-y-hidden no-sb"
                data-lens-part="tabs-nav"
                role="tablist"
                @keydown="onTabKey"
            >
                <button
                    v-for="tab in navTabs"
                    :key="tab"
                    type="button"
                    role="tab"
                    :aria-selected="activeTab === tab"
                    class="relative flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 h-full whitespace-nowrap text-ld-sm font-medium cursor-pointer transition-colors"
                    data-lens-part="tab"
                    :class="
                        activeTab === tab
                            ? 'text-(--lens-accent-text) after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-(--lens-accent)'
                            : 'text-muted hover:text-(--lens-strong) hover:bg-(--lens-inset)'
                    "
                    @click="selectTab(tab)"
                    @contextmenu.prevent="openTabMenu($event, tab)"
                >
                    <svg
                        v-if="settings.tabIcons && tabIcon(tab)"
                        class="w-3.5 h-3.5 shrink-0"
                        :class="activeTab === tab ? 'text-(--lens-accent-text)' : 'opacity-70'"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                        v-html="tabIcon(tab)"
                    ></svg>
                    <span data-lens-part="tab-label">{{ tabLabel(tab) }}</span>
                    <span
                        v-if="settings.pinnedTab === tab"
                        class="w-1.5 h-1.5 rounded-full bg-(--lens-accent) shrink-0"
                        title="Default tab on load"
                        data-lens-part="tab-pin"
                    ></span>
                    <span
                        v-if="tabCount(tab) !== null && tabCount(tab) !== 0"
                        class="font-mono text-[10.5px] leading-none font-medium tabular-nums"
                        :class="activeTab === tab ? 'text-(--lens-accent-text)' : 'text-faint'"
                        data-lens-part="tab-count"
                        >{{ tabCount(tab) }}</span
                    >
                    <span
                        v-if="tab === 'queries' && queryStats.nPlusOne > 0"
                        class="text-(--lens-warn) text-[10.5px] font-medium tabular-nums"
                        title="Call sites running the same query with different bindings"
                        data-lens-part="tab-warn"
                        >{{ queryStats.nPlusOne }} N+1</span
                    >
                    <span
                        v-if="tab === 'queries' && queryStats.failed > 0"
                        class="text-(--lens-error) text-[10.5px] font-medium tabular-nums"
                        title="Failed queries"
                        data-lens-part="tab-warn"
                        >{{ queryStats.failed }} err</span
                    >
                    <span
                        v-if="mutedTabs.has(tab)"
                        class="text-(--lens-warn)"
                        title="Paused"
                        ><svg
                            class="w-3 h-3"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                        >
                            <rect
                                x="6"
                                y="5"
                                width="4"
                                height="14"
                                rx="1"
                            />
                            <rect
                                x="14"
                                y="5"
                                width="4"
                                height="14"
                                rx="1"
                            /></svg
                    ></span>
                </button>
                <button
                    v-if="hiddenTabsWithData.length > 0"
                    type="button"
                    class="ml-1 self-center shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-ld-xs font-medium border border-line bg-(--lens-inset) text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong) cursor-pointer whitespace-nowrap"
                    data-lens-part="hidden-tabs"
                    :title="`Hidden tabs with data: ${hiddenTabsTooltip}`"
                    aria-haspopup="menu"
                    @click="openHiddenTabsMenu"
                >
                    <span>+{{ hiddenTabsWithData.length }}</span>
                    <span class="hidden sm:inline">hidden</span>
                </button>
            </nav>

            <div
                class="shrink-0 flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 border-l border-line text-muted text-xs"
                data-lens-part="meta"
            >
                <RequestPicker
                    ref="picker"
                    :requests="listedRequests"
                    :total="pageRequests.length"
                    :scope="requestScope"
                    :scope-counts="scopeCounts"
                    :selected-id="selectedRequestId"
                    :counts="tabCounts"
                    :n-plus-one="nPlusOneRequests"
                    :max-height="
                        inTab
                            ? 'calc(100vh - 48px)'
                            : lowDrawer
                              ? 'min(480px, 70vh)'
                              : `calc(min(${drawerHeight}px, 85vh) - 48px)`
                    "
                    :upward="lowDrawer"
                    :docked="wide && !lowDrawer"
                    :panel-open="panelOpen"
                    :unread="unread"
                    :new-count="newSinceUnfollow"
                    @select="selectRequest"
                    @menu="openRequestMenu"
                    @read-all="markRead([...unread])"
                    @latest="goLatest"
                    @toggle-panel="panelOpen = !panelOpen"
                    @scope="requestScope = $event"
                />
                <span
                    v-if="durationLabel"
                    class="hidden xl:inline-flex shrink-0 font-mono text-ld-xs text-faint tabular-nums pr-1"
                    title="Request duration"
                    >{{ durationLabel }}</span
                >
                <UpdateNotice
                    class="hidden sm:block"
                    :url="lensUrl"
                    :upward="lowDrawer"
                />
                <BaselineControl
                    class="hidden md:block"
                    :can-save="selectedKey !== null && !!selectedRecord && loaded.has(selectedRecord.id)"
                    :baseline="selectedBaseline"
                    :is-baseline-run="selectedBaseline?.record_id === selectedRecord?.id"
                    :comparison="comparison"
                    :upward="lowDrawer"
                    :route-key="selectedKey"
                    :default-name="selectedRecord?.git?.branch || selectedRecord?.git?.commit || ''"
                    @save="saveBaseline"
                    @rename="(name) => selectedBaseline && renameBaseline(selectedBaseline.key, name)"
                    @remove="selectedBaseline && removeBaseline(selectedBaseline.key)"
                    @compare="selectTab('compare')"
                />
                <div class="flex items-center gap-0.5 shrink-0">
                    <button
                        v-if="configDiffCount > 0"
                        type="button"
                        class="h-6 px-2 mr-0.5 inline-flex items-center gap-1 rounded-md text-ld-xs font-medium text-(--lens-warn) hover:bg-(--lens-warn-soft) cursor-pointer whitespace-nowrap"
                        :disabled="configFixing"
                        :title="`${configDiffTitle} — Click to update laradumps.yaml`"
                        @click="syncConfig"
                    >
                        <span>{{ configFixing ? 'Syncing…' : `Sync yaml (${configDiffCount})` }}</span>
                    </button>
                    <span
                        v-else-if="configFixed"
                        class="hidden sm:inline px-1.5 mr-0.5 text-ld-xs font-medium text-muted"
                    >
                        yaml synced
                    </span>
                    <button
                        v-if="isRecordingTab(activeTab) && mutedTabs.has(activeTab)"
                        type="button"
                        class="h-6 px-1.5 inline-flex items-center gap-1 rounded-md bg-(--lens-warn-soft) text-(--lens-warn) text-ld-xs font-medium cursor-pointer"
                        :title="`Resume ${TAB_LABELS[activeTab]}`"
                        :aria-label="`Resume ${TAB_LABELS[activeTab]}`"
                        aria-pressed="true"
                        @click="toggleMute(activeTab)"
                    >
                        Resume
                    </button>
                    <button
                        v-else-if="isRecordingTab(activeTab)"
                        type="button"
                        class="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        :title="`Pause ${TAB_LABELS[activeTab]} for the next requests`"
                        :aria-label="`Pause ${TAB_LABELS[activeTab]}`"
                        aria-pressed="false"
                        @click="toggleMute(activeTab)"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            aria-hidden="true"
                        >
                            <path d="M9 5v14M15 5v14" />
                        </svg>
                    </button>
                    <button
                        v-else-if="!lensPaused && activeTab !== 'settings'"
                        type="button"
                        class="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        title="Pause Lens in this browser"
                        aria-label="Pause Lens in this browser"
                        aria-pressed="false"
                        data-lens-part="pause-lens"
                        @click="togglePause"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            aria-hidden="true"
                        >
                            <path d="M9 5v14M15 5v14" />
                        </svg>
                    </button>
                    <button
                        v-if="lensPaused"
                        type="button"
                        class="h-6 px-1.5 inline-flex items-center gap-1 rounded-md bg-(--lens-warn-soft) text-(--lens-warn) text-ld-xs font-medium cursor-pointer"
                        title="Resume Lens in this browser"
                        aria-label="Resume Lens in this browser"
                        aria-pressed="true"
                        data-lens-part="pause-all"
                        @click="togglePause"
                    >
                        Paused
                    </button>
                    <button
                        type="button"
                        class="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        :class="activeTab === 'settings' ? 'text-(--lens-strong) bg-(--lens-raised)' : 'text-muted'"
                        title="Settings"
                        aria-label="Settings"
                        :aria-pressed="activeTab === 'settings'"
                        @click="selectTab(activeTab === 'settings' ? 'home' : 'settings')"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                        >
                            <path
                                d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
                            />
                            <circle
                                cx="12"
                                cy="12"
                                r="3"
                            />
                        </svg>
                    </button>
                    <button
                        type="button"
                        class="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        title="More"
                        aria-label="More actions"
                        aria-haspopup="menu"
                        data-lens-part="more"
                        @click="openMoreMenu"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <circle
                                cx="5"
                                cy="12"
                                r="1.6"
                            />
                            <circle
                                cx="12"
                                cy="12"
                                r="1.6"
                            />
                            <circle
                                cx="19"
                                cy="12"
                                r="1.6"
                            />
                        </svg>
                    </button>
                    <button
                        v-if="!inTab"
                        type="button"
                        class="hidden sm:inline-flex w-7 h-7 items-center justify-center rounded-md text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        :title="
                            !pinned && !pageModal
                                ? 'Dock below page as a bar'
                                : barOnly
                                  ? 'Open panel'
                                  : 'Minimize to bar (Esc)'
                        "
                        :aria-label="
                            !pinned && !pageModal ? 'Dock below page as a bar' : barOnly ? 'Open panel' : 'Minimize'
                        "
                        :aria-expanded="pinned || pageModal ? !barOnly : undefined"
                        @click="toggleBarCollapse"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            aria-hidden="true"
                        >
                            <path :d="barOnly ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'" />
                        </svg>
                    </button>
                    <button
                        v-if="!inTab"
                        type="button"
                        class="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong) cursor-pointer"
                        title="Close (Esc)"
                        aria-label="Close"
                        @click="emit('close')"
                    >
                        <svg
                            class="w-[0.9375rem] h-[0.9375rem]"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            aria-hidden="true"
                        >
                            <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                    </button>
                </div>
            </div>
        </header>

        <div
            v-if="pageNotice && !barOnly"
            class="px-3 sm:px-4 py-1.5 border-b text-xs flex items-center justify-between gap-2"
            :class="
                isExpired
                    ? 'bg-(--lens-error-soft) border-(--lens-error-ring) text-(--lens-error)'
                    : 'bg-(--lens-warn-soft) border-(--lens-warn-ring) text-(--lens-warn)'
            "
            :data-lens-part="pageNotice.part"
        >
            <span>{{ pageNotice.text }}</span>
            <button
                type="button"
                class="shrink-0 underline font-semibold cursor-pointer"
                @click="reloadPage"
            >
                Reload
            </button>
        </div>

        <div
            v-show="!barOnly"
            class="flex-1 flex min-h-0 overflow-hidden relative"
        >
            <main
                class="flex-1 min-h-0 min-w-0 flex flex-col bg-base-100 [container-type:size]"
                @contextmenu="openBodyMenu"
            >
                <div
                    v-if="lensPaused"
                    class="shrink-0 flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs bg-(--lens-warn-soft) text-(--lens-warn) border-b border-(--lens-warn-ring)"
                >
                    <span>Lens paused in this browser.</span>
                    <button
                        type="button"
                        class="ml-auto font-semibold underline cursor-pointer shrink-0"
                        @click="togglePause"
                    >
                        Resume
                    </button>
                </div>
                <div
                    v-else-if="isRecordingTab(activeTab) && mutedTabs.has(activeTab)"
                    class="shrink-0 flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs bg-(--lens-warn-soft) text-(--lens-warn) border-b border-(--lens-warn-ring)"
                >
                    <span>{{ TAB_LABELS[activeTab] }} paused for next requests.</span>
                    <button
                        type="button"
                        class="ml-auto font-semibold underline cursor-pointer shrink-0"
                        @click="toggleMute(activeTab)"
                    >
                        Resume
                    </button>
                </div>
                <div
                    v-if="tabOverflow > 0 && TAB_LABELS[activeTab]"
                    class="shrink-0 px-3 sm:px-4 py-1.5 text-xs bg-(--lens-warn-soft) text-(--lens-warn) border-b border-(--lens-warn-ring)"
                    data-lens-part="tab-overflow"
                >
                    {{ tabOverflow }} {{ TAB_LABELS[activeTab].toLowerCase() }} truncated (limit {{ tabLimit }}). Adjust
                    <code class="font-mono">lens.max_entries</code> in <code class="font-mono">laradumps.yaml</code>.
                </div>
                <div
                    v-if="selectedRecord?.kind === 'test' && selectedRecord.exception"
                    :key="'failure-' + selectedRecord.id"
                    class="shrink-0 max-h-40 overflow-auto px-3 sm:px-4 py-2 text-xs bg-(--lens-error-soft) text-(--lens-error) border-b border-(--lens-error-ring)"
                    data-lens-part="test-failure"
                >
                    <div class="font-semibold">
                        Test failed<span
                            v-if="selectedRecord.route"
                            class="ml-2 font-mono font-normal opacity-80"
                            >{{ selectedRecord.route }}</span
                        >
                    </div>
                    <pre class="mt-1 font-mono whitespace-pre-wrap break-words">{{ selectedRecord.exception }}</pre>
                </div>
                <JobCard
                    v-if="selectedRecord?.kind === 'job' && DATA_TABS.includes(activeTab) && activeTab !== 'jobs'"
                    :key="selectedRecord.id"
                    :record="selectedRecord"
                    :job="selectedJob"
                    :requests="requests"
                    @select="selectRequest"
                />
                <div
                    v-if="latestWithTab"
                    class="shrink-0 flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs text-muted border-b border-line"
                >
                    <span class="min-w-0 truncate">
                        Empty here · Latest {{ TAB_LABELS[activeTab] }}:
                        <span class="font-mono text-(--lens-strong)">{{ latestWithTab.label }}</span>
                        <span class="hidden sm:inline tabular-nums"> at {{ logTime(latestWithTab.at) }}</span>
                    </span>
                    <button
                        type="button"
                        class="ml-auto shrink-0 font-medium text-(--lens-accent-text) cursor-pointer hover:underline"
                        @click="selectRequest(latestWithTab.id)"
                    >
                        Show →
                    </button>
                </div>
                <div class="flex-1 min-h-0 overflow-auto">
                    <div
                        v-if="!ready && activeTab !== 'settings'"
                        class="h-full flex items-center justify-center text-xs text-muted"
                        data-lens-part="loading"
                    >
                        Loading…
                    </div>
                    <div
                        v-else-if="emptyTab"
                        class="h-full flex items-center justify-center px-4 py-2 text-muted"
                        :class="lowDrawer ? 'flex-row gap-2 text-xs' : 'flex-col gap-2.5'"
                        data-lens-part="empty"
                    >
                        <svg
                            class="shrink-0"
                            :class="lowDrawer ? 'w-4 h-4' : 'w-9 h-9'"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.5"
                            aria-hidden="true"
                        >
                            <path d="M3 13l3-8h12l3 8v6H3z" />
                            <path d="M3 13h5l1 2h6l1-2h5" />
                        </svg>
                        <span>Nothing in {{ tabLabel(activeTab) }} for this request</span>
                    </div>
                    <HomeTab
                        v-else-if="activeTab === 'home'"
                        :requests="pageRequests"
                        :stats="pageQueryStats"
                        :query-times="pageQueryTimes"
                        :dumps="pageDumpsCount"
                        :livewire="livewireRows.length"
                        :inertia="inertiaStore.visits.length"
                        :logs="pageLogs"
                        :mails="onPage(mails).length"
                        :jobs="pageJobs"
                        :hidden-tabs="[...hiddenTabs]"
                        :lens-ms="selectedRecord?.lens_ms"
                        @open="openAllRequests"
                        @select="drillIntoRequest"
                        @select-query="drillIntoQuery"
                    />

                    <ProfilerTab
                        v-else-if="activeTab === 'profiler'"
                        :profile="lensProfile"
                        :enabled="Boolean(observers.profiler)"
                        @settings="selectTab('settings')"
                    />

                    <TimelineTab
                        v-else-if="activeTab === 'timeline'"
                        :phases="selectedRecord?.timeline ?? []"
                        :spans="timelineSpans"
                        :query-ms="
                            (selectedRecord?.summary?.query_ms ?? 0) + (selectedRecord?.summary?.overflow_query_ms ?? 0)
                        "
                        :lens-ms="selectedRecord?.lens_ms"
                        :page="!inTab && selectedRecord?.kind === 'page' && selectedRecord.id === documentRequest"
                        :not-recorded="selectedRecord?.summary?.overflow?.queries ?? 0"
                        :overflow="selectedRecord?.summary?.overflow"
                        :overflow-shapes="selectedRecord?.summary?.overflow_shapes"
                        :overflow-query-ms="selectedRecord?.summary?.overflow_query_ms ?? 0"
                        @goto="gotoTab"
                    />

                    <SettingsTab
                        v-else-if="activeTab === 'settings'"
                        :settings="settings"
                        :theme-mode="themeMode"
                        :resolved-theme="theme"
                        @theme="setThemeMode"
                        @pin-tab="(tab) => (settings = { ...settings, pinnedTab: tab || null })"
                        @toggle-tab="toggleHiddenTab"
                        @toggle-observer="toggleYamlObserver"
                        :pinned="pinned"
                        :plugins="plugins"
                        :observers="observers"
                        :observer-busy="observerBusy"
                        :observer-notice="observerNotice"
                        :observer-error="observerError"
                        :store="store"
                        :store-error="storeError"
                        @store-limit="setStoreLimit"
                        @pin="pinned = !pinned"
                        @tab-alert="settings = { ...settings, tabAlert: !settings.tabAlert }"
                        @tab-icons="settings = { ...settings, tabIcons: !settings.tabIcons }"
                        @pill-summary="settings = { ...settings, pillSummary: !settings.pillSummary }"
                        @query-colors="settings = { ...settings, queryColors: !settings.queryColors }"
                        @glass="settings = { ...settings, glass: $event }"
                    />

                    <div
                        v-else-if="activeTab === 'dumps'"
                        class="flex flex-col shrink-0 text-base w-full min-h-full"
                    >
                        <div
                            data-ld-part="toolbar"
                            class="sticky top-0 z-80 shrink-0 flex items-center w-full h-9 px-3 sm:px-4 gap-3 border-b border-line bg-(--lens-inset)"
                        >
                            <span class="flex-1 text-ld-sm font-medium text-(--lens-strong) tabular-nums select-none">
                                {{ screenDumps.length }} {{ screenDumps.length === 1 ? 'dump' : 'dumps' }}
                            </span>
                        </div>
                        <LensDumps :items="screenDumps" />
                        <div
                            v-if="screenDumps.length === 0 && payloadStore.payload.length > 0"
                            class="flex flex-1 items-center justify-center w-full py-20"
                        >
                            <EmptyState screen="home" />
                        </div>
                    </div>

                    <template v-else-if="activeTab === 'queries'">
                        <SubTabs
                            :tabs="queriesSubTabs"
                            :active="activeQueriesSubTab"
                            @select="queriesSubTab = $event"
                        />
                        <QueriesTab
                            v-if="activeQueriesSubTab === 'sql'"
                            :key="selectedRequestId ?? 'all'"
                            :items="selectedQueries"
                            :overflow="queryOverflow"
                            :explain-url="explainUrl"
                            :focus-id="focusedQuery"
                            @focused="focusedQuery = null"
                        >
                            <section
                                v-if="jobQueryGroups.length"
                                class="border-t border-line text-xs font-sans"
                                aria-label="Queries from jobs this request queued"
                            >
                                <p
                                    class="sticky top-0 z-10 px-4 pt-2 pb-1 bg-base-100 text-ld-xs text-muted"
                                    data-lens-part="section"
                                >
                                    Ran later in the queue worker, by jobs this request queued
                                </p>
                                <div
                                    v-for="group in jobQueryGroups"
                                    :key="group.job.id"
                                    class="py-0.5"
                                >
                                    <button
                                        type="button"
                                        class="w-full flex items-center gap-2 px-4 py-1 text-left hover:bg-base-content/4 cursor-pointer"
                                        :title="`Open the queries of ${group.job.path}`"
                                        @click="selectRequest(group.job.id)"
                                    >
                                        <span
                                            class="text-muted"
                                            data-lens-part="job-mark"
                                            >⚙</span
                                        >
                                        <span class="font-mono text-base-content truncate flex-1">{{
                                            group.job.path.split('\\').pop()
                                        }}</span>
                                        <span class="text-muted tabular-nums"
                                            >{{ group.queries.length }}
                                            {{ group.queries.length === 1 ? 'query' : 'queries' }}</span
                                        >
                                        <span class="text-muted">›</span>
                                    </button>
                                    <div
                                        v-for="q in group.queries"
                                        :key="q.id"
                                        class="flex gap-2 pl-9 pr-4 pb-1 font-mono text-muted"
                                    >
                                        <span class="truncate flex-1">{{ q.sql }}</span>
                                        <span class="shrink-0 text-muted tabular-nums font-sans"
                                            >{{ q.ms.toFixed(2) }}ms</span
                                        >
                                    </div>
                                </div>
                            </section>
                        </QueriesTab>
                        <CacheTab
                            v-else-if="activeQueriesSubTab === 'cache'"
                            :rows="shownCache"
                        />
                        <DynamicScreenTab
                            v-else-if="activeDynamicScreen"
                            :screen="activeDynamicScreen"
                        />
                    </template>

                    <LivewireTab
                        v-else-if="activeTab === 'livewire'"
                        :rows="shownLivewire"
                        :all="livewireRows"
                    />

                    <InertiaTab
                        v-else-if="activeTab === 'inertia'"
                        :visits="shownInertia"
                        :all="inertiaStore.visits"
                    />

                    <HistoryTab
                        v-else-if="activeTab === 'history'"
                        :search="api.history"
                        :clear="api.clearHistory"
                        @open="openPastRequest"
                    />

                    <CompareTab
                        v-else-if="activeTab === 'compare' && comparison"
                        :comparison="comparison"
                        :copy="copyComparison"
                        @save-run="saveBaseline"
                        @remove-baseline="removeBaseline"
                    />

                    <CacheTab
                        v-else-if="activeTab === 'cache'"
                        :rows="shownCache"
                    />

                    <ArtisanTab
                        v-else-if="activeTab === 'artisan'"
                        :rows="shownArtisan"
                    />

                    <AuthFlagsTab
                        v-else-if="activeTab === 'auth'"
                        :auth="selectedRecord?.auth ?? null"
                        :gates="shownGates"
                        :flags="selectedRecord?.flags ?? []"
                        :flags-url="lensUrl('/flags')"
                    />

                    <LogsTab
                        v-else-if="activeTab === 'logs'"
                        :logs="shownLogs"
                        :requests="requests"
                    />

                    <JobsTab
                        v-else-if="activeTab === 'jobs'"
                        :jobs="shownJobs"
                        :requests="requests"
                        :selected-id="selectedRequestId"
                        :counts="tabCounts"
                        @open="openJobRecord"
                    />

                    <HttpTab
                        v-else-if="activeTab === 'http'"
                        :items="shownHttpPayloads"
                    />

                    <div
                        v-else-if="activeTab === 'brain'"
                        class="h-full overflow-auto"
                    >
                        <BrainView
                            :items="shownBrains"
                        />
                    </div>

                    <template v-else-if="activeTab === 'mail'">
                        <SubTabs
                            :tabs="mailSubTabs"
                            :active="activeMailSubTab"
                            @select="mailSubTab = $event"
                        />
                        <div
                            v-if="activeMailSubTab === 'emails'"
                            class="h-full overflow-auto"
                        >
                            <MailView
                                :items="shownMails"
                                :in-screen-window="false"
                            />
                        </div>
                        <DynamicScreenTab
                            v-else-if="activeDynamicScreen"
                            :screen="activeDynamicScreen"
                        />
                    </template>

                    <template v-else-if="activeTab === 'inspect'">
                        <SubTabs
                            :tabs="inspectSubTabs"
                            :active="activeInspectSubTab"
                            @select="inspectSubTab = $event"
                        />
                        <AuthFlagsTab
                            v-if="activeInspectSubTab === 'auth'"
                            :auth="selectedRecord?.auth ?? null"
                            :gates="shownGates"
                            :flags="selectedRecord?.flags ?? []"
                            :flags-url="lensUrl('/flags')"
                        />
                        <ArtisanTab
                            v-else-if="activeInspectSubTab === 'artisan'"
                            :rows="shownArtisan"
                        />
                        <DynamicScreenTab
                            v-else-if="activeDynamicScreen"
                            :screen="activeDynamicScreen"
                        />
                    </template>

                    <DynamicScreenTab
                        v-else-if="activeDynamicScreen"
                        :screen="activeDynamicScreen"
                    />
                    <div
                        v-else-if="activeTab === settings.pinnedTab"
                        class="h-full flex items-center justify-center px-4 text-xs text-muted"
                        data-lens-part="pinned-empty"
                    >
                        Nothing for {{ tabLabel(activeTab) }} in this request.
                    </div>
                </div>
            </main>

            <aside
                v-if="showPanel"
                class="relative shrink-0 flex flex-col min-h-0 border-l border-line bg-base-100 text-ld-md"
                :style="{ width: `${panelWidth}px` }"
                data-lens-part="requests"
                aria-label="Requests"
            >
                <div
                    class="group absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize select-none"
                    role="separator"
                    aria-orientation="vertical"
                    title="Drag to resize, double-click to reset"
                    @mousedown="onMouseDownPanel"
                    @dblclick="resetPanel"
                >
                    <div
                        class="mx-auto h-full w-0.5 transition-colors group-hover:bg-base-content/20"
                        :class="{ 'bg-base-content/20': resizingPanel }"
                    ></div>
                </div>
                <RequestList
                    mode="panel"
                    :requests="listedRequests"
                    :scope="requestScope"
                    :scope-counts="scopeCounts"
                    :selected-id="selectedRequestId"
                    :counts="tabCounts"
                    :n-plus-one="nPlusOneRequests"
                    :unread="unread"
                    :new-count="newSinceUnfollow"
                    @select="selectRequest"
                    @menu="openRequestMenu"
                    @read-all="markRead([...unread])"
                    @latest="goLatest"
                    @scope="requestScope = $event"
                />
            </aside>
        </div>
        <footer
            v-if="inTab"
            class="shrink-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 sm:px-4 py-1.5 border-t border-line text-ld-xs text-muted"
            data-lens-part="tab-footer"
        >
            <span
                ><strong class="font-medium text-(--lens-strong)">LaraDumps</strong> · Built with ♥ by
                <a
                    href="https://github.com/luanfreitasdev"
                    target="_blank"
                    rel="noopener"
                    class="text-(--lens-strong) hover:underline"
                    >Luan Freitas</a
                ></span
            >
            <a
                href="https://laradumps.dev"
                target="_blank"
                rel="noopener"
                class="text-(--lens-accent-text) hover:underline"
                >laradumps.dev →</a
            >
        </footer>
        <div
            v-if="notice"
            role="status"
            class="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-lg border border-(--lens-line-strong) bg-(--lens-popover) shadow-lg text-ld-md text-base-content"
        >
            {{ notice }}
        </div>
        <ContextMenu
            v-if="menu"
            :x="menu.x"
            :y="menu.y"
            :items="menu.items"
            @close="menu = null"
        />
    </div>
</template>
