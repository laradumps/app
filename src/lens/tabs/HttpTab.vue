<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import DumpValue from '@ui/dumps/DumpValue.vue';
import {
    buildCurlCommand,
    formatHttpBytes,
    formatHttpMs,
    hasHttpValue,
    pairHttpCalls,
    type HttpCall,
    type WebhookReplayResult
} from '../http-calls';
import { logTime } from '../records';

const props = defineProps<{
    items: Record<string, any>[];
    replayHandler?: (call: HttpCall, targetUrl: string) => Promise<WebhookReplayResult>;
}>();

const paired = computed(() => pairHttpCalls(props.items));
const replays = ref<Record<string, WebhookReplayResult>>({});
const calls = computed(() => {
    const done = replays.value;
    if (Object.keys(done).length === 0) return paired.value;
    return paired.value.map((c) => {
        const r = done[c.id];
        return r
            ? {
                  ...c,
                  status: r.status ?? c.status,
                  durationMs: r.durationMs,
                  responseHeaders: r.responseHeaders,
                  responseBody: r.responseBody
              }
            : c;
    });
});

const filter = ref('');
const statusFilter = ref<'all' | '2xx' | 'err' | 'fake' | 'pending'>('all');
const sort = ref<'order' | 'slowest'>('order');
const layoutMode = ref<'split' | 'expand'>('split');
const selectedId = ref<string | null>(null);
const mobileDetail = ref(false);
const openId = ref<string | null>(null);
const inspectorTab = ref<'response' | 'request' | 'timing'>('response');
const subTab = ref<'body' | 'headers' | 'cookies'>('body');
const copiedId = ref<string | null>(null);
const REPLAY_TARGETS_KEY = 'laradumps.webhook.targets';
const replayTarget = ref('http://127.0.0.1:8000');
const replayingId = ref<string | null>(null);

const readSavedTarget = (projectId?: string): string => {
    try {
        const raw = localStorage.getItem(REPLAY_TARGETS_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        const key = projectId || 'default';
        return map[key] || map.default || 'http://127.0.0.1:8000';
    } catch {
        return 'http://127.0.0.1:8000';
    }
};

const writeSavedTarget = (projectId: string | undefined, value: string): void => {
    try {
        const raw = localStorage.getItem(REPLAY_TARGETS_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        map[projectId || 'default'] = value;
        localStorage.setItem(REPLAY_TARGETS_KEY, JSON.stringify(map));
    } catch {}
};

const stats = computed(() => {
    const list = calls.value;
    let failed = 0;
    let fake = 0;
    let pending = 0;
    let totalMs = 0;
    let totalBytes = 0;
    for (const c of list) {
        if (c.status === null) pending++;
        else if (c.status >= 400) failed++;
        if (!c.real) fake++;
        if (c.durationMs !== null) totalMs += c.durationMs;
        if (c.responseSize !== null) totalBytes += c.responseSize;
    }
    return { total: list.length, failed, fake, pending, totalMs, totalBytes };
});

const shown = computed(() => {
    let list = calls.value;
    if (statusFilter.value === '2xx') list = list.filter((c) => c.status !== null && c.status >= 200 && c.status < 300);
    else if (statusFilter.value === 'err') list = list.filter((c) => c.status !== null && c.status >= 400);
    else if (statusFilter.value === 'fake') list = list.filter((c) => !c.real);
    else if (statusFilter.value === 'pending') list = list.filter((c) => c.status === null);

    const q = filter.value.trim().toLowerCase();
    if (q) {
        list = list.filter(
            (c) =>
                c.url.toLowerCase().includes(q) ||
                c.method.toLowerCase().includes(q) ||
                String(c.status ?? '').includes(q) ||
                c.ideHandle?.class_name?.toLowerCase().includes(q) ||
                c.label.toLowerCase().includes(q)
        );
    }

    return sort.value === 'slowest' ? [...list].sort((a, b) => (b.durationMs ?? -1) - (a.durationMs ?? -1)) : list;
});

watch(
    shown,
    (list) => {
        if (!list.length) {
            selectedId.value = null;
            mobileDetail.value = false;
            openId.value = null;
            return;
        }
        if (!selectedId.value || !list.some((c) => c.id === selectedId.value)) {
            selectedId.value = list[0].id;
        }
    },
    { immediate: true }
);

const selectedCall = computed(() => shown.value.find((c) => c.id === selectedId.value) ?? null);

watch(
    selectedCall,
    (call) => {
        if (!call) return;
        if (call.webhook) {
            replayTarget.value = readSavedTarget(call.originProjectId);
            if (!replays.value[call.id] && call.status === null) {
                inspectorTab.value = 'request';
                subTab.value = 'body';
            }
        }
    },
    { immediate: true }
);

const activeReplay = computed(() => (selectedCall.value ? (replays.value[selectedCall.value.id] ?? null) : null));

const callStatusLabel = (call: HttpCall, fallback: string) => {
    const code = call.status;
    if (code !== null) return String(code);
    return call.webhook ? 'HOOK' : fallback;
};

const callStatusClass = (call: HttpCall) => {
    const code = call.status;
    if (code === null && call.webhook) return 'bg-warning/15 text-warning';
    return statusClass(code);
};

const runReplay = async (call: HttpCall) => {
    if (!props.replayHandler || replayingId.value === call.id) return;
    const target = replayTarget.value.trim();
    if (!target) return;
    writeSavedTarget(call.originProjectId, target);
    replayingId.value = call.id;
    try {
        const res = await props.replayHandler(call, target);
        replays.value = { ...replays.value, [call.id]: res };
        inspectorTab.value = 'response';
        subTab.value = 'body';
    } finally {
        replayingId.value = null;
    }
};

const selectCall = (id: string) => {
    selectedId.value = id;
    mobileDetail.value = true;
    subTab.value = 'body';
};

const toggleExpand = (id: string) => {
    openId.value = openId.value === id ? null : id;
    subTab.value = 'body';
};

const setInspectorTab = (tab: 'response' | 'request' | 'timing') => {
    inspectorTab.value = tab;
    subTab.value = 'body';
};

const methodClass = (method: string) => {
    if (method === 'GET') return 'bg-(--lens-get-soft) text-(--lens-get) ring-1 ring-inset ring-(--lens-get-ring)';
    if (method === 'POST') return 'bg-(--lens-post-soft) text-(--lens-post) ring-1 ring-inset ring-(--lens-post-ring)';
    if (method === 'PUT' || method === 'PATCH')
        return 'bg-(--lens-warn-soft) text-(--lens-warn) ring-1 ring-inset ring-(--lens-warn-ring)';
    return 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)';
};

const statusClass = (status: number | null) => {
    if (status === null) return 'bg-(--lens-inset) text-muted ring-1 ring-inset ring-line';
    if (status >= 400) return 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)';
    if (status >= 300) return 'bg-(--lens-warn-soft) text-(--lens-warn) ring-1 ring-inset ring-(--lens-warn-ring)';
    return 'bg-(--lens-post-soft) text-(--lens-post) ring-1 ring-inset ring-(--lens-post-ring)';
};

const speedClass = (ms: number | null) => {
    if (ms === null) return 'text-muted';
    if (ms > 250) return 'text-error';
    if (ms > 80) return 'text-(--lens-warn)';
    return 'text-muted';
};

const connectPercent = (call: HttpCall) => {
    if (!call.durationMs || !call.connectMs) return 0;
    return Math.min(100, Math.round((call.connectMs / call.durationMs) * 100));
};

const formatRawBody = (raw: unknown): string => {
    if (typeof raw !== 'string') return JSON.stringify(raw, null, 2);
    try {
        return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
        return raw;
    }
};

const copyCurl = async (call: HttpCall) => {
    try {
        await navigator.clipboard.writeText(buildCurlCommand(call));
        copiedId.value = call.id;
        setTimeout(() => {
            if (copiedId.value === call.id) copiedId.value = null;
        }, 1200);
    } catch {}
};

const filterChips = computed(() => {
    const list: { id: typeof statusFilter.value; label: string }[] = [
        { id: 'all', label: `All (${stats.value.total})` },
        { id: '2xx', label: '2xx' }
    ];
    if (stats.value.failed > 0 || statusFilter.value === 'err') {
        list.push({ id: 'err', label: `4xx/5xx (${stats.value.failed})` });
    }
    if (stats.value.fake > 0 || statusFilter.value === 'fake') {
        list.push({ id: 'fake', label: `Fake (${stats.value.fake})` });
    }
    if (stats.value.pending > 0 || statusFilter.value === 'pending') {
        list.push({ id: 'pending', label: `Pending (${stats.value.pending})` });
    }
    return list;
});
</script>

<template>
    <div class="h-full flex flex-col text-ld-md min-h-0">
        <div
            v-if="calls.length"
            class="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-10 px-3 sm:px-3.5 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <div class="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-muted">
                <span>
                    <strong class="font-semibold text-(--lens-strong) tabular-nums">{{ stats.total }}</strong>
                    {{ stats.total === 1 ? 'call' : 'calls' }}
                </span>
                <span class="font-mono tabular-nums">{{ formatHttpMs(stats.totalMs) }}</span>
                <span
                    v-if="stats.totalBytes"
                    class="font-mono tabular-nums"
                    >{{ formatHttpBytes(stats.totalBytes) }}</span
                >
                <span
                    v-if="stats.failed"
                    class="text-(--lens-error) font-medium tabular-nums"
                    >{{ stats.failed }} failed</span
                >
                <span
                    v-if="stats.fake"
                    class="tabular-nums"
                    >{{ stats.fake }} faked</span
                >
                <span
                    v-if="stats.pending"
                    class="text-(--lens-warn) tabular-nums"
                    >{{ stats.pending }} pending</span
                >
            </div>

            <div class="flex flex-wrap items-center gap-1.5 min-w-0 w-full sm:w-auto">
                <div class="flex flex-wrap items-center gap-1">
                    <button
                        v-for="chip in filterChips"
                        :key="chip.id"
                        type="button"
                        class="px-2 py-0.5 rounded-md border text-ld-xs font-medium tabular-nums cursor-pointer transition-colors"
                        :class="
                            statusFilter === chip.id
                                ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                : 'border-line text-muted hover:text-(--lens-strong)'
                        "
                        @click="statusFilter = chip.id"
                    >
                        {{ chip.label }}
                    </button>
                </div>

                <input
                    v-model="filter"
                    type="search"
                    placeholder="Filter URL, host, method…"
                    class="flex-1 sm:flex-initial min-w-[8rem] w-full sm:w-44 h-7 px-2.5 rounded-md border border-(--lens-line-strong) bg-base-100 text-xs text-(--lens-strong) placeholder:text-faint outline-none focus:border-(--lens-accent)"
                />

                <button
                    type="button"
                    class="h-7 px-2 rounded-md border border-line text-muted hover:text-(--lens-strong) hover:bg-(--lens-raised) cursor-pointer"
                    @click="sort = sort === 'order' ? 'slowest' : 'order'"
                >
                    {{ sort === 'order' ? 'Order' : 'Slowest' }}
                </button>

                <div
                    class="hidden @3xl:inline-flex rounded-md border border-line bg-base-100 p-0.5"
                    role="group"
                    aria-label="HTTP layout mode"
                >
                    <button
                        type="button"
                        class="px-2 py-0.5 rounded-xs cursor-pointer"
                        :class="
                            layoutMode === 'split'
                                ? 'bg-base-200 text-(--lens-strong) font-medium ring-1 ring-(--lens-line-strong)'
                                : 'text-muted'
                        "
                        @click="layoutMode = 'split'"
                    >
                        Split
                    </button>
                    <button
                        type="button"
                        class="px-2 py-0.5 rounded-xs cursor-pointer"
                        :class="
                            layoutMode === 'expand'
                                ? 'bg-base-200 text-(--lens-strong) font-medium ring-1 ring-(--lens-line-strong)'
                                : 'text-muted'
                        "
                        @click="layoutMode = 'expand'"
                    >
                        Rows
                    </button>
                </div>
            </div>
        </div>

        <div class="@container flex-1 min-h-0 overflow-hidden">
            <div
                v-if="!shown.length"
                class="h-full flex items-center justify-center px-4 text-xs text-muted"
            >
                {{ calls.length ? 'No HTTP calls match the current filter.' : 'No HTTP client requests recorded yet.' }}
            </div>

            <div
                v-else-if="layoutMode === 'split'"
                class="h-full grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] @3xl:divide-x divide-line overflow-hidden"
            >
                <div
                    class="min-h-0 overflow-y-auto divide-y divide-(--lens-divider)"
                    :class="mobileDetail ? 'hidden @3xl:block' : 'block'"
                >
                    <button
                        v-for="call in shown"
                        :key="call.id"
                        type="button"
                        class="w-full flex items-center gap-2 sm:gap-2.5 px-3 sm:px-3.5 py-2 text-left cursor-pointer transition-colors border-l-2"
                        :class="
                            selectedId === call.id
                                ? 'border-l-(--lens-accent) bg-(--lens-selected)'
                                : 'border-l-transparent hover:bg-(--lens-inset)'
                        "
                        @click="selectCall(call.id)"
                    >
                        <span
                            class="shrink-0 w-13 text-center px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium"
                            :class="methodClass(call.method)"
                            >{{ call.method }}</span
                        >
                        <span
                            class="shrink-0 w-11 text-center px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium tabular-nums"
                            :class="callStatusClass(call)"
                            >{{ callStatusLabel(call, '···') }}</span
                        >
                        <div class="min-w-0 flex-1">
                            <div
                                class="font-mono text-xs truncate"
                                :title="call.url"
                            >
                                <span
                                    v-if="call.webhook"
                                    class="font-semibold text-(--lens-strong)"
                                    >{{ call.webhook.path || '/' }}</span
                                >
                                <template v-else>
                                    <span
                                        v-if="call.host"
                                        class="text-muted"
                                        >{{ call.host }}</span
                                    ><span class="font-medium text-(--lens-strong)">{{ call.path }}</span>
                                </template>
                            </div>
                            <div class="flex flex-wrap items-center gap-x-2 text-ld-xs text-muted">
                                <span
                                    v-if="call.webhook && call.originProjectName"
                                    class="px-1 rounded border border-line text-muted"
                                    >{{ call.originProjectName }}</span
                                >
                                <span
                                    v-if="call.ideHandle && call.ideHandle.class_name !== 'empty'"
                                    class="font-mono truncate"
                                    >{{ call.ideHandle.class_name }}:{{ call.ideHandle.line }}</span
                                >
                                <span
                                    v-if="!call.real"
                                    class="px-1 rounded border border-line text-muted"
                                    >Fake</span
                                >
                                <span
                                    v-if="call.label"
                                    class="px-1 rounded border border-line text-muted"
                                    >{{ call.label }}</span
                                >
                            </div>
                        </div>
                        <div class="shrink-0 flex items-center gap-2 font-mono text-ld-xs tabular-nums">
                            <span
                                v-if="call.responseSize !== null"
                                class="hidden sm:inline text-muted"
                                >{{ formatHttpBytes(call.responseSize) }}</span
                            >
                            <span
                                class="font-medium"
                                :class="speedClass(call.durationMs)"
                                >{{
                                    call.webhook && call.durationMs === null ? 'inbound' : formatHttpMs(call.durationMs)
                                }}</span
                            >
                            <span
                                v-if="call.at !== null"
                                class="hidden md:inline text-faint"
                                >{{ logTime(call.at) }}</span
                            >
                        </div>
                    </button>
                </div>

                <div
                    v-if="selectedCall"
                    class="min-h-0 overflow-y-auto p-3 sm:p-3.5 space-y-3"
                    :class="mobileDetail ? 'block' : 'hidden @3xl:block'"
                >
                    <button
                        type="button"
                        class="@3xl:hidden inline-flex items-center gap-1 text-xs font-medium text-(--lens-accent-text) hover:underline cursor-pointer"
                        @click="mobileDetail = false"
                    >
                        ← Calls ({{ shown.length }})
                    </button>
                    <div class="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-line">
                        <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-1.5 text-xs">
                                <span
                                    class="px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium"
                                    :class="methodClass(selectedCall.method)"
                                    >{{ selectedCall.method }}</span
                                >
                                <span
                                    class="px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium tabular-nums"
                                    :class="callStatusClass(selectedCall)"
                                    >{{ callStatusLabel(selectedCall, 'PENDING') }}</span
                                >
                                <span
                                    v-if="selectedCall.webhook && selectedCall.originProjectName"
                                    class="px-1.5 py-px rounded-md border border-line text-muted text-ld-xs"
                                    >{{ selectedCall.originProjectName }}</span
                                >
                                <span
                                    v-if="selectedCall.webhook?.source_ip"
                                    class="font-mono text-muted"
                                    >{{ selectedCall.webhook.source_ip }}</span
                                >
                                <span
                                    v-if="!selectedCall.real"
                                    class="px-1.5 py-px rounded-md border border-line text-muted text-ld-xs"
                                    >Fake</span
                                >
                                <span
                                    v-if="selectedCall.requestType"
                                    class="px-1.5 py-px rounded-md bg-(--lens-inset) border border-line text-muted text-ld-xs"
                                    >{{ selectedCall.requestType }}</span
                                >
                                <span
                                    v-if="selectedCall.at !== null"
                                    class="font-mono text-faint"
                                    >{{ logTime(selectedCall.at) }}</span
                                >
                            </div>
                            <div class="font-mono text-xs break-all">
                                <span
                                    v-if="selectedCall.host"
                                    class="text-muted"
                                    >{{ selectedCall.host }}</span
                                ><span class="font-semibold text-(--lens-strong)">{{ selectedCall.path }}</span>
                            </div>
                            <DumpLink
                                v-if="selectedCall.ideHandle && selectedCall.ideHandle.class_name !== 'empty'"
                                :ide-handler="selectedCall.ideHandle"
                                class="text-xs font-mono text-(--lens-link) hover:underline"
                            />
                        </div>

                        <button
                            type="button"
                            class="shrink-0 px-2 py-1 rounded-md border border-line text-xs text-muted hover:text-(--lens-strong) cursor-pointer"
                            @click="copyCurl(selectedCall)"
                        >
                            {{ copiedId === selectedCall.id ? 'Copied' : 'Copy cURL' }}
                        </button>
                    </div>

                    <div
                        v-if="selectedCall.webhook && props.replayHandler"
                        class="rounded-lg border border-line bg-(--lens-inset) px-2.5 py-2 space-y-1.5 text-xs"
                    >
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="font-medium text-(--lens-strong) shrink-0">Local tunnel replay</span>
                            <input
                                v-model="replayTarget"
                                type="url"
                                placeholder="http://127.0.0.1:8000"
                                class="h-7 flex-1 min-w-44 px-2 rounded-md border border-(--lens-line-strong) bg-base-100 font-mono text-xs text-(--lens-strong) outline-none focus:border-(--lens-accent)"
                                @keydown.enter.prevent="runReplay(selectedCall)"
                            />
                            <button
                                type="button"
                                class="h-7 px-2.5 rounded-md bg-(--lens-accent) text-(--lens-accent-content) font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                                :disabled="replayingId === selectedCall.id || !replayTarget.trim()"
                                @click="runReplay(selectedCall)"
                            >
                                {{ replayingId === selectedCall.id ? 'Replaying…' : 'Replay' }}
                            </button>
                        </div>
                        <div
                            v-if="activeReplay"
                            class="flex flex-wrap items-center gap-2 font-mono text-ld-xs"
                        >
                            <span
                                class="px-1.5 py-px rounded-md font-medium tabular-nums"
                                :class="
                                    activeReplay.ok
                                        ? statusClass(activeReplay.status)
                                        : 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)'
                                "
                            >
                                {{ activeReplay.status ?? 'ERR' }} {{ activeReplay.statusText }}
                            </span>
                            <span class="text-muted">{{ formatHttpMs(activeReplay.durationMs) }}</span>
                            <span class="text-muted truncate">{{ activeReplay.targetUrl }}</span>
                            <span
                                v-if="activeReplay.resigned?.length"
                                class="text-muted"
                                >re-signed: {{ activeReplay.resigned.join(', ') }}</span
                            >
                            <span
                                v-if="activeReplay.error"
                                class="text-(--lens-error) break-all"
                                >{{ activeReplay.error }}</span
                            >
                        </div>
                    </div>

                    <div
                        class="flex items-center gap-1 border-b border-line pb-2 text-xs overflow-x-auto no-sb whitespace-nowrap"
                    >
                        <button
                            type="button"
                            class="px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors"
                            :class="
                                inspectorTab === 'response'
                                    ? 'bg-(--lens-selected) text-(--lens-strong) ring-1 ring-(--lens-line-strong)'
                                    : 'text-muted hover:text-(--lens-strong)'
                            "
                            @click="setInspectorTab('response')"
                        >
                            Response ({{ selectedCall.status ?? 'Pending' }})
                        </button>
                        <button
                            type="button"
                            class="px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors"
                            :class="
                                inspectorTab === 'request'
                                    ? 'bg-(--lens-selected) text-(--lens-strong) ring-1 ring-(--lens-line-strong)'
                                    : 'text-muted hover:text-(--lens-strong)'
                            "
                            @click="setInspectorTab('request')"
                        >
                            Request ({{ selectedCall.requestType || 'Payload' }})
                        </button>
                        <button
                            type="button"
                            class="px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors"
                            :class="
                                inspectorTab === 'timing'
                                    ? 'bg-(--lens-selected) text-(--lens-strong) ring-1 ring-(--lens-line-strong)'
                                    : 'text-muted hover:text-(--lens-strong)'
                            "
                            @click="setInspectorTab('timing')"
                        >
                            Timing &amp; Meta
                        </button>
                    </div>

                    <template v-if="inspectorTab === 'response'">
                        <div class="flex items-center gap-1.5 text-xs">
                            <button
                                type="button"
                                class="px-2 py-0.5 rounded-md border cursor-pointer"
                                :class="
                                    subTab === 'body'
                                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                        : 'border-line text-muted'
                                "
                                @click="subTab = 'body'"
                            >
                                Body
                            </button>
                            <button
                                type="button"
                                class="px-2 py-0.5 rounded-md border cursor-pointer"
                                :class="
                                    subTab === 'headers'
                                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                        : 'border-line text-muted'
                                "
                                @click="subTab = 'headers'"
                            >
                                Headers
                            </button>
                            <button
                                type="button"
                                class="px-2 py-0.5 rounded-md border cursor-pointer"
                                :class="
                                    subTab === 'cookies'
                                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                        : 'border-line text-muted'
                                "
                                @click="subTab = 'cookies'"
                            >
                                Cookies
                            </button>
                        </div>

                        <div
                            class="rounded-lg border border-line bg-(--lens-inset) p-2.5 text-xs font-mono overflow-x-auto"
                        >
                            <template v-if="subTab === 'body'">
                                <div
                                    v-if="activeReplay?.error"
                                    class="text-(--lens-error) break-all"
                                >
                                    {{ activeReplay.error }}
                                </div>
                                <DumpValue
                                    v-else-if="hasHttpValue(selectedCall.responseBody)"
                                    :value="selectedCall.responseBody"
                                />
                                <span
                                    v-else
                                    class="text-muted"
                                    >{{
                                        selectedCall.webhook && !activeReplay
                                            ? 'Inbound webhook — click Replay above to forward locally.'
                                            : selectedCall.status === null
                                              ? 'Waiting for response…'
                                              : 'Empty response body'
                                    }}</span
                                >
                            </template>
                            <template v-else-if="subTab === 'headers'">
                                <DumpValue
                                    v-if="hasHttpValue(selectedCall.responseHeaders)"
                                    :value="selectedCall.responseHeaders"
                                />
                                <span
                                    v-else
                                    class="text-muted"
                                    >No response headers</span
                                >
                            </template>
                            <template v-else>
                                <DumpValue
                                    v-if="hasHttpValue(selectedCall.cookies)"
                                    :value="selectedCall.cookies"
                                />
                                <span
                                    v-else
                                    class="text-muted"
                                    >No response cookies</span
                                >
                            </template>
                        </div>
                    </template>

                    <template v-else-if="inspectorTab === 'request'">
                        <div class="flex items-center gap-1.5 text-xs">
                            <button
                                type="button"
                                class="px-2 py-0.5 rounded-md border cursor-pointer"
                                :class="
                                    subTab === 'body'
                                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                        : 'border-line text-muted'
                                "
                                @click="subTab = 'body'"
                            >
                                Payload
                            </button>
                            <button
                                type="button"
                                class="px-2 py-0.5 rounded-md border cursor-pointer"
                                :class="
                                    subTab === 'headers'
                                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                        : 'border-line text-muted'
                                "
                                @click="subTab = 'headers'"
                            >
                                Headers
                            </button>
                        </div>

                        <div
                            class="rounded-lg border border-line bg-(--lens-inset) p-2.5 text-xs font-mono overflow-x-auto space-y-2"
                        >
                            <template v-if="subTab === 'headers'">
                                <DumpValue
                                    v-if="hasHttpValue(selectedCall.requestHeaders)"
                                    :value="selectedCall.requestHeaders"
                                />
                                <span
                                    v-else
                                    class="text-muted"
                                    >No request headers</span
                                >
                            </template>
                            <template v-else>
                                <DumpValue
                                    v-if="hasHttpValue(selectedCall.requestData)"
                                    :value="selectedCall.requestData"
                                />
                                <pre
                                    v-else-if="hasHttpValue(selectedCall.requestBody)"
                                    class="whitespace-pre-wrap break-all m-0"
                                    >{{ formatRawBody(selectedCall.requestBody) }}</pre>
                                <span
                                    v-else
                                    class="text-muted"
                                    >Empty request payload</span
                                >
                            </template>
                        </div>
                    </template>

                    <template v-else>
                        <div class="space-y-2.5 text-xs">
                            <div class="rounded-lg border border-line bg-(--lens-inset) p-3 space-y-2">
                                <div class="flex items-center justify-between">
                                    <span class="text-muted">Duration breakdown</span>
                                    <span class="font-mono font-semibold text-(--lens-strong) tabular-nums">{{
                                        formatHttpMs(selectedCall.durationMs)
                                    }}</span>
                                </div>
                                <template v-if="selectedCall.durationMs !== null">
                                    <div class="h-2 rounded-full bg-(--lens-line) overflow-hidden flex">
                                        <div
                                            class="bg-(--lens-warn)"
                                            :style="{ width: `${connectPercent(selectedCall)}%` }"
                                        ></div>
                                        <div
                                            class="bg-(--lens-link)"
                                            :style="{ width: `${100 - connectPercent(selectedCall)}%` }"
                                        ></div>
                                    </div>
                                    <div class="flex flex-wrap gap-4 font-mono text-muted">
                                        <span>connect {{ formatHttpMs(selectedCall.connectMs ?? 0) }}</span>
                                        <span
                                            >wait/transfer
                                            {{
                                                formatHttpMs(
                                                    Math.max(0, selectedCall.durationMs - (selectedCall.connectMs ?? 0))
                                                )
                                            }}</span
                                        >
                                    </div>
                                </template>
                                <div
                                    v-else
                                    class="text-muted"
                                >
                                    Timing is recorded once the response arrives.
                                </div>
                            </div>

                            <div
                                class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
                            >
                                <div
                                    class="grid grid-cols-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5"
                                >
                                    <span class="text-muted">URL</span>
                                    <span class="font-mono break-all text-(--lens-strong)">{{ selectedCall.url }}</span>
                                </div>
                                <div
                                    class="grid grid-cols-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5"
                                >
                                    <span class="text-muted">Mode</span>
                                    <span class="font-mono">{{
                                        selectedCall.real ? 'Real network (curl)' : 'Fake (Http::fake)'
                                    }}</span>
                                </div>
                                <div
                                    v-if="selectedCall.requestSize !== null"
                                    class="grid grid-cols-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5"
                                >
                                    <span class="text-muted">Request size</span>
                                    <span class="font-mono">{{ formatHttpBytes(selectedCall.requestSize) }}</span>
                                </div>
                                <div
                                    v-if="selectedCall.responseSize !== null"
                                    class="grid grid-cols-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5"
                                >
                                    <span class="text-muted">Response size</span>
                                    <span class="font-mono">{{ formatHttpBytes(selectedCall.responseSize) }}</span>
                                </div>
                                <div
                                    v-if="selectedCall.relatedJob?.display_name"
                                    class="grid grid-cols-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5"
                                >
                                    <span class="text-muted">Job</span>
                                    <span class="font-mono">{{ selectedCall.relatedJob.display_name }}</span>
                                </div>
                            </div>
                        </div>
                    </template>
                </div>
            </div>

            <div
                v-else
                class="h-full overflow-y-auto flex flex-col divide-y divide-(--lens-divider)"
            >
                <div
                    v-for="call in shown"
                    :key="call.id"
                    class="border-l-2"
                    :class="openId === call.id ? 'border-l-(--lens-accent)' : 'border-l-transparent'"
                >
                    <button
                        type="button"
                        class="w-full flex items-center gap-2 sm:gap-2.5 px-3 sm:px-3.5 py-2 text-left cursor-pointer transition-colors"
                        :class="openId === call.id ? 'bg-(--lens-selected)' : 'hover:bg-(--lens-inset)'"
                        @click="toggleExpand(call.id)"
                    >
                        <span
                            class="shrink-0 w-13 text-center px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium"
                            :class="methodClass(call.method)"
                            >{{ call.method }}</span
                        >
                        <span
                            class="shrink-0 w-11 text-center px-1.5 py-px rounded-md font-mono text-ld-2xs font-medium tabular-nums"
                            :class="statusClass(call.status)"
                            >{{ call.status ?? '···' }}</span
                        >
                        <div class="min-w-0 flex-1">
                            <div
                                class="font-mono text-xs truncate"
                                :title="call.url"
                            >
                                <span
                                    v-if="call.host"
                                    class="text-muted"
                                    >{{ call.host }}</span
                                ><span class="font-medium text-(--lens-strong)">{{ call.path }}</span>
                            </div>
                        </div>
                        <div class="shrink-0 flex items-center gap-2.5 font-mono text-ld-xs tabular-nums">
                            <span
                                v-if="call.responseSize !== null"
                                class="text-muted"
                                >{{ formatHttpBytes(call.responseSize) }}</span
                            >
                            <span
                                class="font-medium"
                                :class="speedClass(call.durationMs)"
                                >{{ formatHttpMs(call.durationMs) }}</span
                            >
                        </div>
                    </button>

                    <div
                        v-if="openId === call.id"
                        class="border-t border-line bg-(--lens-inset)/50 p-3 sm:p-3.5 space-y-2.5 text-xs"
                    >
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <DumpLink
                                v-if="call.ideHandle && call.ideHandle.class_name !== 'empty'"
                                :ide-handler="call.ideHandle"
                                class="font-mono text-(--lens-link) hover:underline"
                            />
                            <button
                                type="button"
                                class="ml-auto px-2 py-0.5 rounded-md border border-line text-muted hover:text-(--lens-strong) cursor-pointer"
                                @click="copyCurl(call)"
                            >
                                {{ copiedId === call.id ? 'Copied' : 'Copy cURL' }}
                            </button>
                        </div>
                        <div class="grid grid-cols-1 @3xl:grid-cols-2 gap-2.5">
                            <div
                                class="rounded-lg border border-line bg-base-100 p-2.5 font-mono overflow-x-auto space-y-1.5"
                            >
                                <div class="text-xs font-sans font-medium text-muted">
                                    Request ({{ call.requestType }})
                                </div>
                                <DumpValue
                                    v-if="hasHttpValue(call.requestData)"
                                    :value="call.requestData"
                                />
                                <pre
                                    v-else-if="hasHttpValue(call.requestBody)"
                                    class="whitespace-pre-wrap break-all m-0"
                                    >{{ formatRawBody(call.requestBody) }}</pre>
                                <span
                                    v-else
                                    class="text-muted"
                                    >Empty payload</span
                                >
                            </div>
                            <div
                                class="rounded-lg border border-line bg-base-100 p-2.5 font-mono overflow-x-auto space-y-1.5"
                            >
                                <div class="text-xs font-sans font-medium text-muted">
                                    Response ({{ call.status ?? 'Pending' }})
                                </div>
                                <DumpValue
                                    v-if="hasHttpValue(call.responseBody)"
                                    :value="call.responseBody"
                                />
                                <span
                                    v-else
                                    class="text-muted"
                                    >{{ call.status === null ? 'Waiting for response…' : 'Empty body' }}</span
                                >
                            </div>
                        </div>
                    </div>
                </div>
                <slot name="tail" />
            </div>
        </div>
    </div>
</template>
