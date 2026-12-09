<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import SpanWaterfall from '../components/SpanWaterfall.vue';
import type { Phase, Span } from '../spans';

export type { Phase };
type ServerTimingRow = { name: string; dur: number; desc: string };

const props = defineProps<{
    phases: Phase[];
    spans?: Span[];
    queryMs: number;
    lensMs?: number;
    page?: boolean;
    notRecorded?: number;
    overflow?: Partial<Record<string, number>>;
    overflowShapes?: { sql: string; count: number; ms: number }[];
    overflowQueryMs?: number;
}>();
const emit = defineEmits<{ (e: 'goto', tab: string): void }>();

const total = computed(() =>
    Math.max(
        props.phases.reduce((end, p) => Math.max(end, p.start + p.ms), 0),
        (props.spans ?? []).reduce((end, e) => Math.max(end, e.t + e.d), 0)
    )
);
const pct = (value: number, scale = total.value) => `${scale > 0 ? Math.min(100, (value / scale) * 100) : 0}%`;
const ms = (value: number) =>
    value >= 1000
        ? `${(value / 1000).toFixed(2)}s`
        : value < 1
          ? `${Math.round(value * 1000)}μs`
          : `${value.toFixed(1)}ms`;

const ttfb = ref<number | null>(null);
const domReady = ref<number | null>(null);
const pageLoad = ref<number | null>(null);
const lcp = ref<number | null>(null);
const cls = ref<number | null>(null);
const serverTiming = ref<ServerTimingRow[]>([]);
const observers: PerformanceObserver[] = [];

const vitalTone = (val: number | null, good: number, poor: number) =>
    val === null
        ? 'text-muted'
        : val <= good
          ? 'text-(--lens-post)'
          : val <= poor
            ? 'text-(--lens-warn)'
            : 'text-error';

const browserRows = computed(() => {
    const list: { label: string; val: number; tone: string }[] = [];
    if (ttfb.value !== null)
        list.push({ label: 'TTFB (first byte)', val: ttfb.value, tone: vitalTone(ttfb.value, 800, 1800) });
    if (domReady.value !== null)
        list.push({ label: 'DOM interactive', val: domReady.value, tone: 'text-(--lens-link)' });
    if (lcp.value !== null)
        list.push({ label: 'LCP (largest paint)', val: lcp.value, tone: vitalTone(lcp.value, 2500, 4000) });
    if (pageLoad.value !== null) list.push({ label: 'Window load', val: pageLoad.value, tone: 'text-muted' });
    return list;
});

const browserScale = computed(() => browserRows.value.reduce((m, r) => Math.max(m, r.val), 1));
const hasPageMetrics = computed(() => Boolean(props.page && (serverTiming.value.length || browserRows.value.length)));

onMounted(() => {
    try {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        if (nav) {
            if (nav.responseStart > 0) ttfb.value = Math.max(0, nav.responseStart - nav.requestStart);
            if (nav.domInteractive > 0) domReady.value = nav.domInteractive;
            if (nav.loadEventEnd > 0) pageLoad.value = nav.loadEventEnd;
            const st = (nav as PerformanceNavigationTiming & { serverTiming?: readonly PerformanceServerTiming[] })
                .serverTiming;
            if (st?.length) {
                serverTiming.value = st.map((e) => ({ name: e.name, dur: e.duration, desc: e.description }));
            }
        }
        if (typeof PerformanceObserver !== 'undefined') {
            const observe = (type: string, cb: (entries: PerformanceEntryList) => void) => {
                try {
                    const po = new PerformanceObserver((list) => cb(list.getEntries()));
                    po.observe({ type, buffered: true } as PerformanceObserverInit);
                    observers.push(po);
                } catch {}
            };
            observe('largest-contentful-paint', (entries) => {
                const last = entries[entries.length - 1];
                if (last) lcp.value = last.startTime;
            });
            let clsSum = 0;
            observe('layout-shift', (entries) => {
                for (const e of entries as (PerformanceEntry & { hadRecentInput?: boolean; value?: number })[]) {
                    if (!e.hadRecentInput && typeof e.value === 'number') clsSum += e.value;
                }
                cls.value = Math.round(clsSum * 1000) / 1000;
            });
        }
    } catch {}
});

onUnmounted(() => {
    for (const po of observers) po.disconnect();
});
</script>

<template>
    <div class="flex h-full flex-col overflow-auto text-ld-md">
        <div
            v-if="!phases.length && !spans?.length"
            class="px-3.5 py-10 text-center text-xs text-muted"
        >
            Select a request to see its timeline.
        </div>
        <div
            class="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 min-h-9 px-3 sm:px-3.5 py-1.5 border-b border-line bg-(--lens-inset) text-xs text-muted"
        >
            <span
                ><strong class="font-semibold text-(--lens-strong) font-mono tabular-nums">{{ ms(total) }}</strong>
                server</span
            >
            <span
                v-if="queryMs"
                class="font-mono tabular-nums"
                >{{ ms(queryMs) }} queries</span
            >
            <span
                v-if="lensMs !== undefined"
                title="Time spent by LaraDumps Lens middleware"
                class="font-mono tabular-nums"
                >Lens <strong class="text-(--lens-post)">{{ ms(lensMs) }}</strong></span
            >
            <span
                v-if="page"
                class="hidden sm:inline text-(--lens-line-strong)"
                >|</span
            >
            <span
                v-if="page && ttfb !== null"
                class="font-mono tabular-nums"
                >TTFB <strong :class="vitalTone(ttfb, 800, 1800)">{{ ms(ttfb) }}</strong></span
            >
            <span
                v-if="page && lcp !== null"
                class="font-mono tabular-nums"
                >LCP <strong :class="vitalTone(lcp, 2500, 4000)">{{ ms(lcp) }}</strong></span
            >
            <span
                v-if="page && cls !== null"
                class="font-mono tabular-nums"
                >CLS <strong :class="vitalTone(cls, 0.1, 0.25)">{{ cls.toFixed(3) }}</strong></span
            >
        </div>

        <div
            v-if="spans?.length || phases.length"
            class="flex flex-1 flex-col"
            :class="hasPageMetrics ? 'min-h-56' : 'min-h-0'"
        >
            <SpanWaterfall
                class="min-h-0 flex-1"
                :spans="spans ?? []"
                :phases="phases"
                :total="total"
                :not-recorded="notRecorded ?? 0"
                :overflow="overflow"
                :overflow-shapes="overflowShapes"
                :overflow-query-ms="overflowQueryMs ?? 0"
                @goto="emit('goto', $event)"
            />
        </div>

        <template v-if="page && serverTiming.length">
            <div class="px-3 sm:px-3.5 pt-3 pb-1.5 text-xs font-medium text-muted">Server-Timing header</div>
            <div
                v-for="(row, i) in serverTiming"
                :key="`st-${i}`"
                class="grid grid-cols-[minmax(6rem,11rem)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(9rem,14rem)_minmax(0,1fr)_4.5rem] gap-2 sm:gap-3 items-center px-3 sm:px-3.5 py-1.5 border-b border-(--lens-divider) text-xs"
            >
                <span class="truncate font-mono text-(--lens-strong)">{{ row.name }}</span>
                <span class="truncate text-muted">{{ row.desc || '—' }}</span>
                <span class="text-right font-mono tabular-nums text-muted">{{ row.dur > 0 ? ms(row.dur) : '—' }}</span>
            </div>
        </template>

        <template v-if="page && browserRows.length">
            <div class="px-3 sm:px-3.5 pt-3 pb-1.5 text-xs font-medium text-muted">Browser Web Vitals</div>
            <div
                v-for="row in browserRows"
                :key="row.label"
                class="grid grid-cols-[minmax(6.5rem,10rem)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(9rem,14rem)_minmax(0,1fr)_4.5rem] gap-2 sm:gap-3 items-center px-3 sm:px-3.5 py-2 border-b border-(--lens-divider)"
            >
                <span class="truncate text-xs text-(--lens-strong)">{{ row.label }}</span>
                <span class="relative h-2 rounded-xs bg-(--lens-inset)">
                    <span
                        class="absolute inset-y-0 left-0 rounded-xs min-w-0.5 bg-(--lens-post)/75"
                        :style="{ width: pct(row.val, browserScale) }"
                    ></span>
                </span>
                <span
                    class="text-right font-mono text-xs tabular-nums"
                    :class="row.tone"
                    >{{ ms(row.val) }}</span
                >
            </div>
        </template>
    </div>
</template>
