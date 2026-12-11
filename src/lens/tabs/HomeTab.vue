<script setup lang="ts">
import { computed, ref } from 'vue';
import type { RequestRecord } from '../request-tree';
import { type QueryStats, SLOW_REQUEST_MS, slowQueryMs, isErrorLog, isWarningLog } from '../query-stats';
import { homeMarkdown, ms } from '../home-markdown';

type Tab = 'dumps' | 'queries' | 'livewire' | 'inertia' | 'logs' | 'jobs' | 'mail';
type HomeJob = { name: string; status: string; exception: string };
type HomeLog = { level: string; message: string; exception: { class: string; file: string; line: number } | null };
type QueryTimePoint = { ms: number; sql: string; failed: boolean; requestId: string; id: string };
type Issue = {
    level: 'error' | 'warn' | 'info';
    title: string;
    detail: string;
    source: string;
    tab: Tab | null;
    select?: string;
    query?: { requestId: string; id: string };
    action?: { label: string; run: () => void };
};

const props = defineProps<{
    requests: RequestRecord[];
    stats: QueryStats;
    queryTimes?: QueryTimePoint[];
    dumps: number;
    livewire: number;
    inertia?: number;
    logs: HomeLog[];
    mails: number;
    jobs: HomeJob[];
    hiddenTabs: string[];
    lensMs?: number;
}>();

const emit = defineEmits<{
    (e: 'open', tab: Tab): void;
    (e: 'select', id: string): void;
    (e: 'select-query', requestId: string, id: string): void;
}>();

const LIST_LIMIT = 3;

const statusClass = (status: number) =>
    status >= 500 ? 'text-(--lens-error)' : status >= 400 ? 'text-(--lens-warn)' : 'text-faint';

const errorLogs = computed(() => props.logs.filter(isErrorLog));
const failedJobs = computed(() => props.jobs.filter((job) => job.status === 'Failed'));
const warningLogs = computed(() => props.logs.filter(isWarningLog));

const slowestRequests = computed(() =>
    [...props.requests].sort((a, b) => b.duration_ms - a.duration_ms).slice(0, LIST_LIMIT)
);
const TOOLS_OFF_COOKIE = 'laradumps_lens_tools_off';
const readToolsOff = () =>
    new Set(
        decodeURIComponent(
            document.cookie
                .split('; ')
                .find((c) => c.startsWith(`${TOOLS_OFF_COOKIE}=`))
                ?.slice(TOOLS_OFF_COOKIE.length + 1) ?? ''
        )
            .split(',')
            .filter(Boolean)
    );
const toolsOff = ref(readToolsOff());
const setToolOff = (id: string, off: boolean) => {
    const next = new Set(toolsOff.value);
    if (off) next.add(id);
    else next.delete(id);
    toolsOff.value = next;
    const value = encodeURIComponent([...next].join(','));
    document.cookie = value
        ? `${TOOLS_OFF_COOKIE}=${value}; path=/; SameSite=Lax; max-age=31536000`
        : `${TOOLS_OFF_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
};
const debugTools = computed(() => {
    const tools = new Map<string, { id: string; name: string; queries: number; ms: number }>();
    for (const r of props.requests)
        for (const t of r.debug_tools ?? []) {
            const prev = tools.get(t.id);
            tools.set(t.id, {
                id: t.id,
                name: t.name,
                queries: (prev?.queries ?? 0) + t.queries,
                ms: (prev?.ms ?? 0) + t.ms
            });
        }
    return [...tools.values()];
});
const toolsOn = computed(() => debugTools.value.filter((t) => !toolsOff.value.has(t.id)));
const toolsSwitchedOff = computed(() =>
    [...toolsOff.value].map((id) => ({
        id,
        name: debugTools.value.find((t) => t.id === id)?.name ?? id[0].toUpperCase() + id.slice(1)
    }))
);
const totalDuration = computed(() => props.requests.reduce((sum, r) => sum + r.duration_ms, 0));

const inRequests = (requests: number) => (requests > 1 ? ` · in ${requests} requests` : '');
const buildIssues = (limit: number) => {
    const list: Issue[] = toolsOn.value.map((t) => ({
        level: 'error',
        title: `${t.name} is on`,
        detail:
            t.id === 'xdebug'
                ? 'Slows every request. Set xdebug.mode=off when you are not debugging.'
                : t.queries
                  ? `Slows every request: +${ms(t.ms)} in ${t.queries} ${t.queries === 1 ? 'query' : 'queries'} hidden from Queries.`
                  : 'Can slow every request.',
        source: '',
        tab: null,
        action: t.id === 'xdebug' ? undefined : { label: 'Turn off', run: () => setToolOff(t.id, true) }
    }));
    const scope = props.requests;

    for (const r of scope) {
        if (r.status >= 500 && r.kind === 'test')
            list.push({
                level: 'error',
                title: `Test failed: ${r.path}`,
                detail: r.exception || r.path,
                source: r.route ?? '',
                tab: null,
                select: r.id
            });
        else if (r.status >= 500)
            list.push({
                level: 'error',
                title: `${r.status} response`,
                detail: `${r.method} ${r.path}`,
                source: '',
                tab: null
            });
    }
    const failed = new Map<string, { detail: string; sources: string[]; times: number }>();
    for (const q of props.stats.failedQueries) {
        const detail = q.error || q.sql;
        const seen = failed.get(detail) ?? { detail, sources: [], times: 0 };
        seen.times++;
        if (q.source && !seen.sources.includes(q.source)) seen.sources.push(q.source);
        failed.set(detail, seen);
    }
    for (const q of failed.values()) {
        list.push({
            level: 'error',
            title: q.times > 1 ? `Query failed ${q.times} times` : 'Query failed',
            detail: q.detail,
            source: q.sources.join(' · '),
            tab: 'queries'
        });
    }
    for (const log of errorLogs.value.slice(0, limit)) {
        list.push({
            level: 'error',
            title: log.exception ? log.exception.class : `Log ${log.level}`,
            detail: log.message,
            source: log.exception ? `${log.exception.file.split('/').pop()}:${log.exception.line}` : '',
            tab: 'logs'
        });
    }
    for (const job of failedJobs.value.slice(0, limit)) {
        list.push({
            level: 'error',
            title: 'Job failed',
            detail: `${job.name}: ${job.exception}`,
            source: '',
            tab: 'jobs'
        });
    }
    for (const g of props.stats.nPlusOneGroups.slice(0, limit)) {
        list.push({
            level: 'warn',
            title:
                (g.suggestion ? `N+1 ×${g.runs} · Try ${g.suggestion}` : `N+1, ran ${g.runs} times`) +
                inRequests(g.requests),
            detail: g.sql,
            source: g.sources.join(' · '),
            tab: 'queries'
        });
    }
    if (props.stats.slowest && props.stats.slowest.time >= slowQueryMs.value) {
        const q = props.stats.slowest;
        list.push({
            level: 'warn',
            title: `Slow query, ${ms(q.time)}`,
            detail: q.sql,
            source: q.source,
            tab: 'queries',
            query: q.requestId && q.id ? { requestId: q.requestId, id: q.id } : undefined
        });
    }
    for (const r of scope) {
        if (r.duration_ms >= SLOW_REQUEST_MS)
            list.push({
                level: 'warn',
                title: `Slow request, ${ms(r.duration_ms)}`,
                detail: `${r.method} ${r.path}`,
                source: '',
                tab: null
            });
    }
    for (const g of props.stats.duplicateGroups.slice(0, limit)) {
        list.push({
            level: 'warn',
            title: `Duplicate, ran ${g.runs} times${inRequests(g.requests)}`,
            detail: g.sql,
            source: g.sources.join(' · '),
            tab: 'queries'
        });
    }
    if (warningLogs.value.length > 0) {
        list.push({
            level: 'warn',
            title: `${warningLogs.value.length} log ${warningLogs.value.length === 1 ? 'warning' : 'warnings'}`,
            detail: warningLogs.value[0].message,
            source: '',
            tab: 'logs'
        });
    }
    const dropped = scope.reduce((sum, r) => sum + (r.dropped ?? 0), 0);
    if (dropped > 0) {
        list.push({
            level: 'info',
            title: `${dropped} entries not recorded`,
            detail: 'Raise lens.max_entries in laradumps.yaml to keep more.',
            source: '',
            tab: null
        });
    }

    return list;
};
const issues = computed(() => buildIssues(LIST_LIMIT));

const hiddenGroups = computed(
    () =>
        Math.max(0, props.stats.nPlusOneGroups.length - LIST_LIMIT) +
        Math.max(0, props.stats.duplicateGroups.length - LIST_LIMIT) +
        Math.max(0, errorLogs.value.length - LIST_LIMIT) +
        Math.max(0, failedJobs.value.length - LIST_LIMIT)
);

const metrics = computed(() => allMetrics.value.filter((m) => !props.hiddenTabs.includes(m.tab)));

const allMetrics = computed(() => [
    {
        tab: 'queries' as Tab,
        label: 'Queries',
        value: props.stats.count,
        detail: props.stats.count ? `${ms(props.stats.time)} total` : '',
        alert: props.stats.failed > 0 ? 'error' : props.stats.nPlusOne > 0 || props.stats.duplicates > 0 ? 'warn' : ''
    },
    { tab: 'dumps' as Tab, label: 'Dumps', value: props.dumps, detail: '', alert: '' },
    { tab: 'livewire' as Tab, label: 'Livewire', value: props.livewire, detail: '', alert: '' },
    { tab: 'inertia' as Tab, label: 'Inertia', value: props.inertia ?? 0, detail: '', alert: '' },
    {
        tab: 'logs' as Tab,
        label: 'Logs',
        value: props.logs.length,
        detail: errorLogs.value.length
            ? `${errorLogs.value.length} ${errorLogs.value.length === 1 ? 'error' : 'errors'}`
            : '',
        alert: errorLogs.value.length ? 'error' : warningLogs.value.length ? 'warn' : ''
    },
    {
        tab: 'jobs' as Tab,
        label: 'Jobs',
        value: props.jobs.length,
        detail: failedJobs.value.length ? `${failedJobs.value.length} failed` : '',
        alert: failedJobs.value.length ? 'error' : ''
    },
    { tab: 'mail' as Tab, label: 'Mail', value: props.mails, detail: '', alert: '' }
]);

const queryNotes = computed(() =>
    [
        props.stats.failed ? `${props.stats.failed} failed` : '',
        props.stats.nPlusOne ? `${props.stats.nPlusOne} N+1` : '',
        props.stats.duplicates ? `${props.stats.duplicates} dup` : ''
    ].filter(Boolean)
);

const levelClass = (level: Issue['level']) =>
    level === 'error' ? 'bg-(--lens-error)' : level === 'warn' ? 'bg-(--lens-warn)' : 'bg-(--lens-link)';

const CHART_W = 320;
const CHART_H = 84;
const CHART_PAD_TOP = 6;
const CHART_PAD_BOTTOM = 2;
const PLOT_H = CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM;

const hoveredRequest = ref<number | null>(null);
const hoveredQuery = ref<number | null>(null);

const requestChart = computed(() => {
    const total = props.requests.length;
    const offset = Math.max(0, total - 30);
    const slice = props.requests.slice(offset);
    if (!slice.length)
        return {
            bars: [],
            max: 0,
            avg: 0,
            avgY: 0,
            peak: null as null | { n: number; method: string; path: string; ms: number }
        };

    let peakIdx = 0;
    let sum = 0;
    for (let i = 0; i < slice.length; i++) {
        const d = slice[i].duration_ms || 0;
        sum += d;
        if (d > (slice[peakIdx].duration_ms || 0)) peakIdx = i;
    }
    const max = Math.max(slice[peakIdx].duration_ms || 0, 1);
    const avg = sum / slice.length;
    const gap = slice.length > 18 ? 2 : 4;
    const rawW = (CHART_W - gap * Math.max(0, slice.length - 1)) / slice.length;
    const w = Math.min(18, Math.max(3, rawW));
    const step = w + gap;

    const bars = slice.map((r, i) => {
        const dur = r.duration_ms || 0;
        const h = Math.max(3, Math.round((dur / max) * PLOT_H));
        const y = CHART_PAD_TOP + PLOT_H - h;
        const color =
            r.status >= 500
                ? 'var(--lens-error)'
                : dur >= SLOW_REQUEST_MS || r.status >= 400
                  ? 'var(--lens-warn)'
                  : 'var(--lens-line-strong)';
        return {
            id: r.id,
            n: offset + i + 1,
            method: r.kind === 'job' ? 'JOB' : r.method,
            path: r.path,
            ms: dur,
            x: Math.round(i * step),
            y,
            w: Math.round(w),
            h,
            color,
            isPeak: i === peakIdx && slice.length > 1
        };
    });

    const peakBar = bars[peakIdx];
    const avgY = Math.round(CHART_PAD_TOP + PLOT_H - (avg / max) * PLOT_H);
    return {
        bars,
        max: slice[peakIdx].duration_ms || 0,
        avg,
        avgY,
        peak: { n: peakBar.n, method: peakBar.method, path: peakBar.path, ms: peakBar.ms }
    };
});

const queryChart = computed(() => {
    const all = props.queryTimes ?? [];
    if (!all.length)
        return { bars: [], max: 0, avg: 0, p95: 0, avgY: 0, slowest: null as null | { ms: number; sql: string } };

    const sorted = [...all].map((q) => q.ms).sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
    const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;

    const slice = all.slice(-40);
    let maxIdx = 0;
    for (let i = 1; i < slice.length; i++) {
        if (slice[i].ms > slice[maxIdx].ms) maxIdx = i;
    }
    const max = Math.max(slice[maxIdx].ms, 1);
    const gap = slice.length > 24 ? 1.5 : 3;
    const rawW = (CHART_W - gap * Math.max(0, slice.length - 1)) / slice.length;
    const w = Math.min(16, Math.max(2.5, rawW));
    const step = w + gap;

    const bars = slice.map((q, i) => {
        const h = Math.max(3, Math.round((q.ms / max) * PLOT_H));
        const y = CHART_PAD_TOP + PLOT_H - h;
        const color = q.failed
            ? 'var(--lens-error)'
            : q.ms >= slowQueryMs.value
              ? 'var(--lens-warn)'
              : 'var(--lens-line-strong)';
        return {
            ms: q.ms,
            sql: q.sql,
            failed: q.failed,
            requestId: q.requestId,
            id: q.id,
            x: Number((i * step).toFixed(1)),
            y,
            w: Number(w.toFixed(1)),
            h,
            color,
            isPeak: i === maxIdx && slice.length > 1
        };
    });

    const avgY = Math.round(CHART_PAD_TOP + PLOT_H - (avg / max) * PLOT_H);
    return {
        bars,
        max: slice[maxIdx].ms,
        avg,
        p95,
        avgY,
        slowest: { ms: slice[maxIdx].ms, sql: slice[maxIdx].sql }
    };
});

const copied = ref<'idle' | 'done' | 'failed'>('idle');
const copyForAi = async () => {
    const text = homeMarkdown({
        requests: props.requests,
        issues: buildIssues(Infinity),
        metrics: metrics.value.map((m) => ({
            label: m.label,
            value: m.value,
            detail: [m.detail, m.tab === 'queries' ? queryNotes.value.join(' · ') : ''].filter(Boolean).join(' · ')
        })),
        requestChart: requestChart.value,
        queryChart: queryChart.value
    });
    try {
        await navigator.clipboard.writeText(text);
        copied.value = 'done';
    } catch {
        copied.value = 'failed';
    }
    setTimeout(() => (copied.value = 'idle'), 2000);
};
</script>

<template>
    <div class="h-full overflow-auto p-3 sm:p-4 space-y-4 text-ld-md">
        <section class="flex flex-wrap items-baseline justify-between gap-2">
            <div class="flex items-baseline gap-2">
                <span class="font-semibold text-(--lens-strong)"
                    >{{ requests.length }} {{ requests.length === 1 ? 'request' : 'requests' }}</span
                >
                <span class="text-xs font-mono text-muted tabular-nums">{{ ms(totalDuration) }} total</span>
            </div>
            <button
                v-if="requests.length"
                type="button"
                class="px-2 py-0.5 rounded-md text-xs font-medium text-(--lens-accent-text) cursor-pointer hover:bg-(--lens-accent-soft)"
                data-lens-part="copy-for-ai"
                title="Copy everything on this page as Markdown to paste into an AI chat"
                @click="copyForAi"
            >
                {{ copied === 'done' ? 'Copied' : copied === 'failed' ? 'Copy failed' : 'Copy for AI' }}
            </button>
        </section>

        <section>
            <h3 class="text-xs font-medium text-muted mb-1.5">
                Needs attention<span
                    v-if="issues.length"
                    class="ml-1 font-mono text-(--lens-strong)"
                    >({{ issues.length }})</span
                >
            </h3>
            <p
                v-if="issues.length === 0"
                class="text-xs text-muted"
            >
                No errors, N+1 patterns, duplicates, or slow queries.
            </p>
            <ul
                v-else
                class="divide-y divide-(--lens-divider)"
            >
                <li
                    v-for="(issue, i) in issues"
                    :key="i"
                >
                    <component
                        :is="issue.tab || issue.select ? 'button' : 'div'"
                        type="button"
                        class="w-full flex flex-wrap sm:flex-nowrap items-start gap-2 py-2.5 text-left"
                        :class="{ 'hover:bg-(--lens-raised) cursor-pointer': issue.tab || issue.select }"
                        @click="
                            issue.query
                                ? emit('select-query', issue.query.requestId, issue.query.id)
                                : issue.select
                                  ? emit('select', issue.select)
                                  : issue.tab && emit('open', issue.tab)
                        "
                    >
                        <span
                            class="mt-1.5 w-2 h-2 rounded-full shrink-0"
                            :class="levelClass(issue.level)"
                        ></span>
                        <span class="min-w-0 flex-1">
                            <span class="font-medium text-(--lens-strong)">{{ issue.title }}</span>
                            <span
                                class="block font-mono text-xs text-muted truncate"
                                :title="issue.detail"
                                >{{ issue.detail }}</span
                            >
                        </span>
                        <span
                            v-if="issue.source"
                            class="shrink-0 font-mono text-ld-xs text-faint"
                            >{{ issue.source }}</span
                        >
                        <button
                            v-if="issue.action"
                            type="button"
                            class="shrink-0 px-2 py-0.5 rounded-md text-xs font-medium text-(--lens-accent-text) cursor-pointer hover:bg-(--lens-accent-soft)"
                            data-lens-part="debug-tool-off"
                            title="Turns it off on this app's pages from the next request"
                            @click="issue.action.run()"
                        >
                            {{ issue.action.label }}
                        </button>
                    </component>
                </li>
            </ul>
            <p
                v-if="hiddenGroups > 0"
                class="mt-1.5 text-xs text-muted"
            >
                +{{ hiddenGroups }} more in tabs.
            </p>
        </section>

        <section
            v-if="metrics.length"
            class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-3"
        >
            <button
                v-for="m in metrics"
                :key="m.tab"
                type="button"
                class="group flex flex-col gap-0.5 py-1 text-left cursor-pointer"
                @click="emit('open', m.tab)"
            >
                <span class="text-ld-xs text-muted group-hover:text-(--lens-accent-text)">{{ m.label }}</span>
                <span
                    class="font-mono font-medium tabular-nums text-xl leading-tight"
                    :class="m.value === 0 || m.value === '0' ? 'text-faint' : 'text-(--lens-strong)'"
                    >{{ m.value }}</span
                >
                <span
                    v-if="m.detail || (m.tab === 'queries' && queryNotes.length)"
                    class="text-ld-2xs font-mono truncate"
                    :class="
                        m.alert === 'error'
                            ? 'text-(--lens-error)'
                            : m.alert === 'warn'
                              ? 'text-(--lens-warn)'
                              : 'text-faint'
                    "
                >
                    {{ [m.detail, m.tab === 'queries' ? queryNotes.join(' · ') : ''].filter(Boolean).join(' · ') }}
                </span>
            </button>
        </section>

        <section
            v-if="requests.length > 0"
            class="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
            <div class="flex flex-col gap-2">
                <div class="flex items-baseline justify-between gap-2">
                    <h3 class="text-xs font-medium text-muted">Request duration</h3>
                    <div class="flex items-baseline gap-2 font-mono text-ld-xs tabular-nums">
                        <span class="text-(--lens-strong) font-medium">Peak {{ ms(requestChart.max) }}</span>
                        <span
                            v-if="requestChart.bars.length > 1"
                            class="text-muted"
                            >Avg {{ ms(requestChart.avg) }}</span
                        >
                    </div>
                </div>
                <div class="relative">
                    <svg
                        :viewBox="`0 0 ${CHART_W} ${CHART_H}`"
                        class="w-full h-22 block overflow-visible"
                        role="img"
                        aria-label="Request duration peak chart"
                        @mouseleave="hoveredRequest = null"
                    >
                        <line
                            x1="0"
                            :y1="CHART_PAD_TOP"
                            :x2="CHART_W"
                            :y2="CHART_PAD_TOP"
                            stroke="var(--lens-line)"
                            stroke-dasharray="2 3"
                            stroke-width="1"
                        />
                        <line
                            v-if="requestChart.bars.length > 1"
                            x1="0"
                            :y1="requestChart.avgY"
                            :x2="CHART_W"
                            :y2="requestChart.avgY"
                            stroke="var(--lens-line-strong)"
                            stroke-dasharray="3 3"
                            stroke-width="1"
                        />
                        <line
                            x1="0"
                            :y1="CHART_H - CHART_PAD_BOTTOM"
                            :x2="CHART_W"
                            :y2="CHART_H - CHART_PAD_BOTTOM"
                            stroke="var(--lens-line)"
                            stroke-width="1"
                        />
                        <rect
                            v-for="(bar, idx) in requestChart.bars"
                            :key="bar.id"
                            :x="bar.x"
                            :y="bar.y"
                            :width="bar.w"
                            :height="bar.h"
                            rx="2"
                            :fill="
                                bar.isPeak && bar.color === 'var(--lens-line-strong)' ? 'var(--lens-accent)' : bar.color
                            "
                            :opacity="hoveredRequest === idx || (hoveredRequest === null && bar.isPeak) ? 1 : 0.72"
                            class="cursor-pointer transition-opacity"
                            @mouseenter="hoveredRequest = idx"
                            @click="emit('select', bar.id)"
                        >
                            <title>#{{ bar.n }} {{ bar.method }} {{ bar.path }} · {{ ms(bar.ms) }}</title>
                        </rect>
                    </svg>
                </div>
                <div class="flex items-center justify-between gap-2 text-ld-xs font-mono text-muted min-h-4">
                    <template v-if="hoveredRequest !== null && requestChart.bars[hoveredRequest]">
                        <span class="truncate text-(--lens-strong)">
                            #{{ requestChart.bars[hoveredRequest].n }} {{ requestChart.bars[hoveredRequest].method }}
                            {{ requestChart.bars[hoveredRequest].path }}
                        </span>
                        <span class="shrink-0 tabular-nums text-(--lens-strong)">{{
                            ms(requestChart.bars[hoveredRequest].ms)
                        }}</span>
                    </template>
                    <template v-else-if="requestChart.peak">
                        <span class="truncate"
                            >Peak: #{{ requestChart.peak.n }} {{ requestChart.peak.method }}
                            {{ requestChart.peak.path }}</span
                        >
                        <span class="shrink-0 tabular-nums">{{ ms(requestChart.peak.ms) }}</span>
                    </template>
                </div>
            </div>

            <div class="flex flex-col gap-2">
                <div class="flex items-baseline justify-between gap-2">
                    <h3 class="text-xs font-medium text-muted">Query latency</h3>
                    <div
                        v-if="queryChart.bars.length"
                        class="flex items-baseline gap-2 font-mono text-ld-xs tabular-nums"
                    >
                        <span class="text-(--lens-strong) font-medium">Max {{ ms(queryChart.max) }}</span>
                        <span
                            v-if="queryChart.bars.length > 1"
                            class="text-muted"
                            >p95 {{ ms(queryChart.p95) }}</span
                        >
                    </div>
                </div>
                <div
                    v-if="queryChart.bars.length"
                    class="relative"
                >
                    <svg
                        :viewBox="`0 0 ${CHART_W} ${CHART_H}`"
                        class="w-full h-22 block overflow-visible"
                        role="img"
                        aria-label="Query latency chart"
                        @mouseleave="hoveredQuery = null"
                    >
                        <line
                            x1="0"
                            :y1="CHART_PAD_TOP"
                            :x2="CHART_W"
                            :y2="CHART_PAD_TOP"
                            stroke="var(--lens-line)"
                            stroke-dasharray="2 3"
                            stroke-width="1"
                        />
                        <line
                            v-if="queryChart.bars.length > 1"
                            x1="0"
                            :y1="queryChart.avgY"
                            :x2="CHART_W"
                            :y2="queryChart.avgY"
                            stroke="var(--lens-line-strong)"
                            stroke-dasharray="3 3"
                            stroke-width="1"
                        />
                        <line
                            x1="0"
                            :y1="CHART_H - CHART_PAD_BOTTOM"
                            :x2="CHART_W"
                            :y2="CHART_H - CHART_PAD_BOTTOM"
                            stroke="var(--lens-line)"
                            stroke-width="1"
                        />
                        <rect
                            v-for="(bar, idx) in queryChart.bars"
                            :key="idx"
                            :x="bar.x"
                            :y="bar.y"
                            :width="bar.w"
                            :height="bar.h"
                            rx="1.5"
                            :fill="
                                bar.isPeak && bar.color === 'var(--lens-line-strong)' ? 'var(--lens-accent)' : bar.color
                            "
                            :opacity="hoveredQuery === idx || (hoveredQuery === null && bar.isPeak) ? 1 : 0.72"
                            class="cursor-pointer transition-opacity"
                            @mouseenter="hoveredQuery = idx"
                            @click="
                                bar.requestId && bar.id
                                    ? emit('select-query', bar.requestId, bar.id)
                                    : emit('open', 'queries')
                            "
                        >
                            <title>{{ ms(bar.ms) }} · {{ bar.sql }}</title>
                        </rect>
                    </svg>
                </div>
                <div
                    v-else
                    class="h-22 flex items-center justify-center text-xs text-muted"
                >
                    No queries recorded yet.
                </div>
                <div class="flex items-center justify-between gap-2 text-ld-xs font-mono text-muted min-h-4">
                    <template v-if="hoveredQuery !== null && queryChart.bars[hoveredQuery]">
                        <span class="truncate text-(--lens-strong)">{{
                            queryChart.bars[hoveredQuery].sql || 'Query'
                        }}</span>
                        <span class="shrink-0 tabular-nums text-(--lens-strong)">{{
                            ms(queryChart.bars[hoveredQuery].ms)
                        }}</span>
                    </template>
                    <template v-else-if="queryChart.slowest">
                        <span class="truncate">Slowest: {{ queryChart.slowest.sql || 'Query' }}</span>
                        <span class="shrink-0 tabular-nums">{{ ms(queryChart.slowest.ms) }}</span>
                    </template>
                </div>
            </div>
        </section>

        <section v-if="requests.length > 1">
            <h3 class="text-xs font-medium text-muted mb-1.5">Slowest requests</h3>
            <ul class="divide-y divide-(--lens-divider)">
                <li
                    v-for="r in slowestRequests"
                    :key="r.id"
                >
                    <button
                        type="button"
                        class="w-full flex items-center gap-2 py-2 text-left hover:bg-(--lens-raised) cursor-pointer"
                        :title="`${r.status} ${r.method} ${r.path}`"
                        @click="emit('select', r.id)"
                    >
                        <span
                            class="w-6 text-ld-2xs font-medium font-mono shrink-0"
                            :class="statusClass(r.status)"
                            >{{ r.status >= 200 && r.status < 300 ? '' : r.status }}</span
                        >
                        <span class="font-mono font-semibold text-xs shrink-0">{{ r.method }}</span>
                        <span
                            class="font-mono text-xs truncate flex-1 text-(--lens-strong)"
                            :title="r.path"
                            >{{ r.path }}</span
                        >
                        <span class="shrink-0 font-mono text-xs text-muted tabular-nums">{{ ms(r.duration_ms) }}</span>
                    </button>
                </li>
            </ul>
        </section>

        <footer
            class="pt-2 border-t border-(--lens-divider) flex flex-wrap items-center gap-x-3 gap-y-1 text-ld-xs text-muted"
        >
            <span class="inline-flex items-center gap-1.5">
                <span class="size-1.5 rounded-full bg-(--lens-post)"></span>
                <span>Lens footprint</span>
                <strong class="font-mono text-(--lens-strong)">{{ lensMs !== undefined ? ms(lensMs) : '<1ms' }}</strong>
            </span>
            <span
                v-for="t in toolsSwitchedOff"
                :key="t.id"
                class="inline-flex items-center gap-1.5"
                data-lens-part="debug-tool"
            >
                <span class="size-1.5 rounded-full bg-(--lens-faint)"></span>
                <span>{{ t.name }} off</span>
                <button
                    type="button"
                    class="underline cursor-pointer hover:text-(--lens-strong)"
                    @click="setToolOff(t.id, false)"
                >
                    Turn on
                </button>
            </span>
            <span>·</span>
            <span>~0.6 KB HTML injected</span>
            <span>·</span>
            <span>Shadow DOM isolated</span>
        </footer>
    </div>
</template>
