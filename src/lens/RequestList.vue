<script lang="ts">
import type { RequestRecord } from './request-tree';

export const KINDS: Partial<Record<RequestRecord['kind'], string>> = {
    ajax: 'xhr',
    fetch: 'fetch',
    api: 'api',
    asset: 'asset',
    livewire: 'livewire',
    inertia: 'inertia',
    redirect: '302',
    job: 'job',
    command: 'artisan',
    schedule: 'schedule',
    test: 'test'
};
export type RequestScope = 'http' | 'background' | 'all';
export const SCOPES: { key: RequestScope; label: string; title: string }[] = [
    { key: 'http', label: 'HTTP', title: 'Requests this browser made' },
    {
        key: 'background',
        label: 'Background',
        title: 'Jobs, commands, schedules, tests and requests from outside the browser'
    },
    { key: 'all', label: 'All', title: 'Everything, in order' }
];
export const methodOf = (r: RequestRecord) => (r.kind === 'job' ? 'JOB' : r.method);
export const pathOf = (r: RequestRecord) => (r.kind === 'job' ? r.path.split('\\').pop() || r.path : r.path);
export const methodColor = (method: string) => (method === 'GET' ? 'text-muted' : 'text-(--lens-strong)');
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';

const props = defineProps<{
    requests: RequestRecord[];
    selectedId: string | null;
    counts: Record<string, Partial<Record<string, number>>>;
    nPlusOne: Set<string>;
    mode: 'popover' | 'panel';
    unread?: Set<string>;
    newCount?: number;
    scope?: RequestScope;
    scopeCounts?: Record<RequestScope, number>;
    dockable?: boolean;
}>();

const emit = defineEmits<{
    (e: 'select', id: string): void;
    (e: 'close'): void;
    (e: 'menu', id: string, x: number, y: number): void;
    (e: 'read-all'): void;
    (e: 'latest'): void;
    (e: 'scope', scope: RequestScope): void;
    (e: 'dock'): void;
    (e: 'seen'): void;
}>();

const filter = ref('');
const sortBy = ref<'latest' | 'peak'>('latest');
const cursor = ref(0);
const scrolled = ref(false);
const list = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);

const kindOf = (r: RequestRecord) => {
    const kind = KINDS[r.kind];
    return kind === methodOf(r).toLowerCase() ? undefined : kind;
};
const formatDuration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms.toFixed(2)}ms`);
const formatTime = (at: number) => (at ? new Date(at * 1000).toLocaleTimeString([], { hour12: false }) : '');
const dockLabel = computed(() => (props.mode === 'panel' ? 'Show as a menu' : 'Show as a sidebar'));
const queriesLabel = (id: string) => {
    const n = props.counts[id]?.queries ?? 0;
    return `${n} ${n === 1 ? 'query' : 'queries'}`;
};

const rows = computed(() => {
    // Annotate redirect chains chronologically: a 3xx redirect followed within 5s by a GET/page request.
    const annotated = props.requests.map((r, i) => {
        const prev = i > 0 ? props.requests[i - 1] : null;
        const isRedirect = r.kind === 'redirect' || (r.status >= 300 && r.status < 400);
        const fromRedirect =
            Boolean(prev) &&
            (prev!.kind === 'redirect' || (prev!.status >= 300 && prev!.status < 400)) &&
            Math.abs((r.started_at || 0) - (prev!.started_at || 0)) <= 5;
        return { r, n: i + 1, isRedirect, fromRedirect };
    });
    const filtered = annotated.reverse().filter(({ r, n }) => {
        const term = filter.value.trim().toLowerCase();
        return (
            !term || `#${n} ${r.status} ${methodOf(r)} ${KINDS[r.kind] ?? ''} ${r.path}`.toLowerCase().includes(term)
        );
    });
    if (sortBy.value === 'peak') {
        return [...filtered].sort((a, b) => (b.r.duration_ms || 0) - (a.r.duration_ms || 0) || b.n - a.n);
    }
    return filtered;
});

const selectedIndex = () => rows.value.findIndex(({ r }) => r.id === props.selectedId);
const highlighted = (i: number, id: string) => (props.mode === 'panel' ? id === props.selectedId : i === cursor.value);

const scrollIntoView = () =>
    nextTick(() => list.value?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'nearest' }));

const onScroll = () => {
    scrolled.value = (list.value?.scrollTop ?? 0) > 8;
    if (!scrolled.value && props.newCount) emit('seen');
};
watch(
    () => props.newCount,
    () => nextTick(onScroll)
);

watch([filter, sortBy], () => (cursor.value = 0));
watch(
    () => props.selectedId,
    () => props.mode === 'panel' && scrollIntoView()
);

onMounted(async () => {
    cursor.value = Math.max(0, selectedIndex());
    if (props.mode === 'popover') input.value?.focus();
    await scrollIntoView();
    onScroll();
});

const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
        if (props.mode === 'popover') {
            e.stopPropagation();
            emit('close');
        } else if (filter.value) {
            e.stopPropagation();
            filter.value = '';
        }
        return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.key === 'Enter') {
        const row = rows.value[props.mode === 'panel' ? Math.max(0, selectedIndex()) : cursor.value];
        if (row) emit('select', row.r.id);
        return;
    }
    const from = props.mode === 'panel' ? selectedIndex() : cursor.value;
    const next = Math.min(rows.value.length - 1, Math.max(0, from + (e.key === 'ArrowDown' ? 1 : -1)));
    if (props.mode === 'panel') {
        const row = rows.value[next];
        if (row) emit('select', row.r.id);
    } else {
        cursor.value = next;
        scrollIntoView();
    }
};
</script>

<template>
    <div class="flex-1 min-h-0 flex flex-col">
        <div class="shrink-0 flex items-center gap-1.5 h-10 px-3 border-b border-line">
            <label class="flex-1 min-w-0 flex items-center gap-2">
                <svg
                    class="w-3 h-3 shrink-0 text-muted"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                >
                    <path d="M9 6l6 6-6 6" />
                </svg>
                <input
                    ref="input"
                    v-model="filter"
                    :placeholder="`Filter ${requests.length} requests`"
                    aria-label="Filter requests"
                    class="flex-1 min-w-0 border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-muted"
                    @keydown="onKey"
                />
            </label>
            <button
                v-if="unread?.size"
                type="button"
                class="shrink-0 px-1.5 py-0.5 rounded text-ld-xs font-medium text-muted hover:text-(--lens-strong) hover:bg-(--lens-raised) cursor-pointer whitespace-nowrap"
                @click="emit('read-all')"
            >
                Mark {{ unread.size }} read
            </button>
            <button
                type="button"
                class="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-ld-xs font-medium cursor-pointer transition-colors"
                :class="
                    sortBy === 'peak'
                        ? 'bg-(--lens-accent-soft) text-(--lens-accent-text) border-transparent'
                        : 'border-transparent text-muted hover:text-(--lens-strong) hover:border-line'
                "
                :aria-pressed="sortBy === 'peak'"
                :title="sortBy === 'peak' ? 'Sorted by slowest first' : 'Sort by slowest first'"
                @click="sortBy = sortBy === 'peak' ? 'latest' : 'peak'"
            >
                <svg
                    class="w-3 h-3 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    <path d="M3 17l6-6 4 4 8-8" />
                    <path d="M17 7h4v4" />
                </svg>
                <span>Peak</span>
            </button>
            <button
                v-if="dockable"
                type="button"
                class="shrink-0 grid place-items-center size-6 rounded text-muted cursor-pointer hover:text-(--lens-strong) hover:bg-(--lens-raised)"
                data-lens-part="request-dock"
                :title="dockLabel"
                :aria-label="dockLabel"
                @click="emit('dock')"
            >
                <svg
                    class="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    <rect
                        x="3"
                        y="4"
                        width="18"
                        height="16"
                        rx="2"
                    />
                    <path :d="mode === 'panel' ? 'M3 10h18' : 'M15 4v16'" />
                </svg>
            </button>
        </div>
        <div
            v-if="scope && scopeCounts"
            class="shrink-0 flex items-center gap-1 h-8 px-3 border-b border-line"
            role="tablist"
            aria-label="Request source"
            data-lens-part="request-scope"
        >
            <button
                v-for="s in SCOPES"
                :key="s.key"
                type="button"
                role="tab"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-ld-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
                :class="
                    scope === s.key
                        ? 'bg-(--lens-accent-soft) text-(--lens-accent-text) border-transparent'
                        : 'border-transparent text-muted hover:text-(--lens-strong) hover:border-line'
                "
                :aria-selected="scope === s.key"
                :title="s.title"
                @click="emit('scope', s.key)"
            >
                {{ s.label }}
                <span class="tabular-nums opacity-70">{{ scopeCounts[s.key] }}</span>
            </button>
        </div>
        <div
            ref="list"
            class="flex-1 min-h-0 overflow-auto outline-none"
            :class="mode === 'popover' ? 'max-h-[calc(8*(2.5rem+1px))] sm:max-h-[calc(8*(2rem+1px))]' : ''"
            role="listbox"
            aria-label="Requests"
            :tabindex="mode === 'panel' ? 0 : undefined"
            @keydown="onKey"
            @scroll.passive="onScroll"
        >
            <div
                v-if="newCount && scrolled"
                class="sticky top-2 z-10 flex justify-center h-0 overflow-visible"
            >
                <button
                    type="button"
                    class="h-6 px-2.5 rounded-full bg-(--lens-accent) text-(--lens-accent-content) text-ld-xs font-semibold shadow-sm cursor-pointer hover:brightness-105"
                    data-lens-part="new-requests"
                    :title="`${newCount} new ${newCount === 1 ? 'request' : 'requests'} since you picked this one. Show the latest`"
                    @click="emit('latest')"
                >
                    ↑ {{ newCount }} new
                </button>
            </div>
            <button
                v-for="({ r, n, isRedirect, fromRedirect }, i) in rows"
                :key="r.id"
                type="button"
                role="option"
                tabindex="-1"
                data-lens-part="request-row"
                class="flex items-center gap-2 w-full px-3 sm:px-3.5 py-2.5 sm:py-2 min-h-10 sm:min-h-0 border-b border-(--lens-divider) text-left font-mono text-xs cursor-pointer transition-colors"
                :class="
                    highlighted(i, r.id)
                        ? 'bg-(--lens-selected) text-(--lens-strong) shadow-[inset_2px_0_0_var(--lens-accent)]'
                        : 'hover:bg-(--lens-inset)'
                "
                :aria-selected="r.id === selectedId"
                :data-current="highlighted(i, r.id)"
                :data-unread="unread?.has(r.id) ? 'true' : undefined"
                :title="`#${n} · ${r.status || methodOf(r)} ${r.path} · ${formatTime(r.started_at)} · ${queriesLabel(r.id)}${nPlusOne.has(r.id) ? ' · N+1' : ''}`"
                @mousemove="mode === 'popover' && (cursor = i)"
                @click="emit('select', r.id)"
                @contextmenu.prevent="emit('menu', r.id, $event.clientX, $event.clientY)"
            >
                <span
                    v-if="fromRedirect && sortBy === 'latest'"
                    class="shrink-0 text-(--lens-warn) text-ld-xs"
                    >↳</span
                >
                <span
                    class="shrink-0 min-w-[2.375rem] text-ld-2xs font-semibold"
                    :class="methodColor(methodOf(r))"
                    >{{ methodOf(r) }}</span
                >
                <span
                    v-if="!isRedirect && kindOf(r)"
                    class="shrink-0 text-ld-xs text-faint"
                    data-lens-part="kind"
                    >{{ kindOf(r) }}</span
                >
                <span
                    class="flex-1 min-w-0 truncate"
                    :class="[
                        r.status >= 500
                            ? 'text-error'
                            : r.status >= 400
                              ? 'text-(--lens-warn)'
                              : unread?.has(r.id) || r.id === selectedId
                                ? 'text-(--lens-strong)'
                                : 'text-muted',
                        unread?.has(r.id) ? 'font-semibold' : ''
                    ]"
                    >{{ pathOf(r) }}</span
                >
                <span
                    v-if="nPlusOne.has(r.id)"
                    class="shrink-0 size-1.5 rounded-full bg-(--lens-warn)"
                    aria-label="N+1"
                ></span>
                <span
                    class="shrink-0 w-6 text-right text-ld-xs tabular-nums"
                    data-lens-part="request-status"
                    :class="r.status >= 500 ? 'text-error' : r.status >= 400 ? 'text-(--lens-warn)' : 'text-muted'"
                    >{{ r.kind === 'job' || (r.status >= 200 && r.status < 300) ? '' : r.status || '' }}</span
                >
                <span class="shrink-0 w-12 sm:w-13 text-right text-ld-xs text-muted tabular-nums">{{
                    formatDuration(r.duration_ms)
                }}</span>
            </button>
            <p
                v-if="rows.length === 0"
                class="px-3.5 py-2 text-muted"
            >
                {{ requests.length ? 'No requests match.' : 'No requests recorded yet.' }}
            </p>
        </div>
    </div>
</template>
