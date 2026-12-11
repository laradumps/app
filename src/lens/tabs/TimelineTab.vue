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
            <template v-if="page">
                <span
                    v-if="domReady !== null"
                    class="font-mono tabular-nums"
                    >DOM <strong class="text-(--lens-link)">{{ ms(domReady) }}</strong></span
                >
                <span
                    v-if="pageLoad !== null"
                    class="font-mono tabular-nums"
                    >Load <strong class="text-(--lens-strong)">{{ ms(pageLoad) }}</strong></span
                >
                <span
                    v-for="(row, i) in serverTiming"
                    :key="`st-${i}`"
                    class="font-mono tabular-nums"
                    :title="`Server-Timing: ${row.desc || row.name}`"
                    >{{ row.name }}
                    <strong class="text-(--lens-strong)">{{ row.dur > 0 ? ms(row.dur) : '—' }}</strong></span
                >
            </template>
        </div>

        <div
            v-if="spans?.length || phases.length"
            class="flex min-h-0 flex-1 flex-col"
            data-lens-part="timeline-waterfall"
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
    </div>
</template>
