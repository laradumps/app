<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
    collapseRepeats,
    filterSpans,
    shortSql,
    spanName,
    SPAN_KIND_LABEL,
    SPAN_KINDS,
    type Phase,
    type Span,
    type SpanKind
} from '../spans';
import SpanDetail from './SpanDetail.vue';

type Row = { key: string; span?: Span; group?: Span[]; repeat?: boolean };
type Place = { left: number; top?: number; bottom?: number; maxHeight: number };
type OverflowShape = { sql: string; count: number; ms: number };

const props = withDefaults(
    defineProps<{
        spans: Span[];
        total: number;
        phases?: Phase[];
        viewHeight?: number;
        notRecorded?: number;
        overflow?: Partial<Record<string, number>>;
        overflowShapes?: OverflowShape[];
        overflowQueryMs?: number;
    }>(),
    {
        viewHeight: 320,
        notRecorded: 0,
        phases: () => [],
        overflow: () => ({}),
        overflowShapes: () => [],
        overflowQueryMs: 0
    }
);
const emit = defineEmits<{ (e: 'goto', tab: string): void }>();

const ROW = 26;
const OVERSCAN = 8;
const GROUP_MIN = 3;
const REPEAT_WINDOW = 0.05;
const MIN_ROWS = 4;
const POP_WIDTH = 416;

const kinds = ref<Set<SpanKind>>(new Set());
const query = ref('');
const selectedId = ref<number | null>(null);
const expanded = ref<Set<number>>(new Set());
const scrollTop = ref(0);
const scroller = ref<HTMLElement | null>(null);
const viewH = ref(props.viewHeight);
let sizer: ResizeObserver | null = null;
onMounted(() => {
    if (!scroller.value) return;
    viewH.value = scroller.value.clientHeight || props.viewHeight;
    if (typeof ResizeObserver === 'undefined') return;
    sizer = new ResizeObserver(() => (viewH.value = scroller.value?.clientHeight || props.viewHeight));
    sizer.observe(scroller.value);
});
onUnmounted(() => sizer?.disconnect());
const root = ref<HTMLElement | null>(null);
const place = ref<Place | null>(null);

const COLOR: Record<SpanKind, string> = {
    query: 'bg-(--lens-link)',
    http: 'bg-(--lens-warn)',
    cache: 'bg-(--lens-post)',
    event: 'bg-(--lens-kind)',
    view: 'bg-pink-500',
    mail: 'bg-indigo-400',
    notification: 'bg-lime-500',
    custom: 'bg-(--lens-accent)'
};
const PLURAL: Record<SpanKind, string> = {
    query: 'queries',
    http: 'calls',
    cache: 'cache ops',
    event: 'events',
    view: 'views',
    mail: 'mails',
    notification: 'notifications',
    custom: 'spans'
};
const PHASE_NAME: Record<string, string> = { 'Middleware and controller': 'Controller' };

const counts = computed(() => {
    const out = Object.fromEntries(SPAN_KINDS.map((k) => [k, 0])) as Record<SpanKind, number>;
    for (const span of props.spans) out[span.kind]++;
    return out;
});
const presentKinds = computed(() => SPAN_KINDS.filter((k) => counts.value[k] > 0));
const shown = computed(() => filterSpans(props.spans, kinds.value, query.value));
const end = computed(() =>
    Math.max(
        props.total,
        props.spans.reduce((m, s) => Math.max(m, s.t + s.d), 0),
        1
    )
);

const rows = computed<Row[]>(() => {
    const gap = end.value * 0.012;
    const small = end.value * 0.012;
    const out: Row[] = [];
    let run: Span[] = [];
    const flush = () => {
        if (run.length >= GROUP_MIN && !expanded.value.has(run[0].id)) out.push({ key: `g${run[0].id}`, group: run });
        else for (const span of run) out.push({ key: `s${span.id}`, span });
        run = [];
    };
    for (const item of collapseRepeats(shown.value, small, end.value * REPEAT_WINDOW, expanded.value)) {
        if (Array.isArray(item)) {
            flush();
            out.push({ key: `r${item[0].id}`, group: item, repeat: true });
            continue;
        }
        const prev = run[run.length - 1];
        const joins =
            prev && prev.kind === item.kind && item.d <= small && prev.d <= small && item.t - (prev.t + prev.d) <= gap;
        if (!joins) flush();
        run.push(item);
    }
    flush();
    return out;
});

const first = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW) - OVERSCAN));
const last = computed(() => Math.min(rows.value.length, Math.ceil((scrollTop.value + viewH.value) / ROW) + OVERSCAN));
const visible = computed(() => rows.value.slice(first.value, last.value));
const selected = computed(() =>
    selectedId.value === null ? null : (props.spans.find((s) => s.id === selectedId.value) ?? null)
);

const ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => ({ f, ms: end.value * f })));
const phaseBars = computed(() => props.phases.filter((p) => p.label && p.ms > 0));
const overflowQueries = computed(() => props.overflow?.queries ?? props.notRecorded ?? 0);
const extraOverflow = computed(() =>
    Object.entries(props.overflow ?? {})
        .filter(([kind, count]) => kind !== 'queries' && (count ?? 0) > 0)
        .map(([kind, count]) => `+${count} ${kind}`)
);
const hasOverflow = computed(() => overflowQueries.value > 0 || extraOverflow.value.length > 0);
const overflowOpen = ref(false);

const ms = (value: number) =>
    value >= 1000
        ? `${(value / 1000).toFixed(2)} s`
        : value < 1
          ? `${Math.round(value * 1000)} μs`
          : `${value.toFixed(value < 10 ? 1 : 0)} ms`;
const pct = (value: number) => Math.min(100, Math.max(0, (value / end.value) * 100));
const rowTitle = (row: Row) => {
    const span = row.span ?? row.group![0];
    const last = row.group?.[row.group.length - 1];
    const when = last ? `${ms(span.t)}–${ms(last.t)}` : `at ${ms(span.t)}`;
    const times = row.group ? ` · ${row.group.length} times` : '';
    const took = row.span && row.span.d > 0 ? ` · ${ms(row.span.d)}` : '';
    const label = row.group && !row.repeat ? `${row.group.length} ${PLURAL[span.kind]}` : span.label;
    return `${label} · ${when}${took}${times}${row.span?.source ? ` · ${row.span.source}` : ''}`;
};
const groupTotal = (group: Span[]) => group.reduce((sum, span) => sum + span.d, 0);

const toggle = (kind: SpanKind) => {
    const next = new Set(kinds.value);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    kinds.value = next;
};

const rowRect = (id: number): DOMRect | null =>
    root.value?.querySelector(`[data-span="${id}"]`)?.getBoundingClientRect() ?? null;

const placeFor = (rect: DOMRect, clientX?: number) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POP_WIDTH, vw - 16);
    const left = Math.min(Math.max(8, (clientX ?? rect.left + 24) - 24), vw - width - 8);
    const below = vh - rect.bottom - 8;
    const above = rect.top - 8;
    place.value =
        below >= 240 || below >= above
            ? { left, top: rect.bottom + 4, maxHeight: Math.min(480, below - 4) }
            : { left, bottom: vh - rect.top + 4, maxHeight: Math.min(480, above - 4) };
};

const reveal = async (id: number) => {
    await nextTick();
    const index = rows.value.findIndex((row) => row.span?.id === id);
    const el = scroller.value;
    if (!el || index < 0) return;
    const top = index * ROW;
    if (top < el.scrollTop) {
        el.scrollTop = top;
        scrollTop.value = el.scrollTop;
    } else if (top + ROW > el.scrollTop + viewH.value) {
        el.scrollTop = top + ROW - viewH.value;
        scrollTop.value = el.scrollTop;
    }
    await nextTick();
};

const select = async (id: number | null, at?: MouseEvent) => {
    selectedId.value = id;
    if (id === null) {
        place.value = null;
        return;
    }
    const span = props.spans.find((s) => s.id === id);
    if (span && !shown.value.includes(span)) {
        kinds.value = new Set();
        query.value = '';
    }
    const group = rows.value.find((row) => row.group?.some((s) => s.id === id));
    if (group?.group) expanded.value = new Set(expanded.value).add(group.group[0].id);
    await reveal(id);
    const rect = rowRect(id);
    if (rect) placeFor(rect, at?.clientX);
};
const onRow = (row: Row, e?: MouseEvent) => {
    if (row.span) select(selectedId.value === row.span.id ? null : row.span.id, e);
    else if (row.group) select(row.group[0].id, e);
};

const step = (delta: number) => {
    if (!shown.value.length) return;
    const index = selectedId.value === null ? -1 : shown.value.findIndex((s) => s.id === selectedId.value);
    select(shown.value[Math.min(shown.value.length - 1, Math.max(0, index + delta))].id);
};
const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'j' || e.key === 'ArrowDown') (e.preventDefault(), step(1));
    else if (e.key === 'k' || e.key === 'ArrowUp') (e.preventDefault(), step(-1));
    else if (e.key === 'Escape' && selectedId.value !== null) (e.stopPropagation(), select(null));
};

watch([kinds, query], () => {
    scrollTop.value = 0;
    if (scroller.value) scroller.value.scrollTop = 0;
});
watch(
    () => props.spans,
    (next, prev) => {
        const same =
            prev &&
            next.length === prev.length &&
            next.every((s, i) => s.id === prev[i].id && s.t === prev[i].t && s.label === prev[i].label);
        if (!same) {
            expanded.value = new Set();
            overflowOpen.value = false;
        }
        if (selectedId.value !== null && !selected.value) select(null);
    }
);
</script>

<template>
    <div
        ref="root"
        class="relative flex h-full min-h-0 flex-col"
        data-lens-part="span-waterfall"
        tabindex="0"
        @keydown="onKey"
    >
        <div class="flex flex-wrap items-center gap-1.5 border-b border-(--lens-divider) px-3 sm:px-3.5 py-2">
            <button
                type="button"
                class="cursor-pointer rounded-md border px-2 py-0.5 text-ld-xs font-medium transition-colors"
                :class="
                    kinds.size === 0
                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                        : 'border-line text-muted hover:text-(--lens-strong)'
                "
                @click="kinds = new Set()"
            >
                All {{ spans.length }}
            </button>
            <button
                v-for="kind in presentKinds"
                :key="kind"
                type="button"
                class="cursor-pointer rounded-md border px-2 py-0.5 text-ld-xs font-medium transition-colors"
                :class="
                    kinds.has(kind)
                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                        : 'border-line text-muted hover:text-(--lens-strong)'
                "
                @click="toggle(kind)"
            >
                {{ SPAN_KIND_LABEL[kind] }} <span class="text-faint font-mono">{{ counts[kind] }}</span>
            </button>
            <input
                v-model="query"
                type="search"
                placeholder="Search SQL, key, URL…"
                class="w-full sm:w-44 sm:ml-auto rounded-md border border-(--lens-line-strong) bg-(--lens-inset) px-2.5 py-1 text-xs text-(--lens-strong) placeholder:text-faint outline-none focus:border-(--lens-accent)"
            />
        </div>

        <div class="flex items-end px-3 sm:px-3.5 pt-2.5 pb-1.5 border-b border-(--lens-divider)">
            <div class="w-36 sm:w-64 shrink-0"></div>
            <div class="relative flex-1 min-w-0">
                <div class="relative h-1.5 rounded-full overflow-hidden bg-(--lens-inset)">
                    <div
                        v-for="(phase, i) in phaseBars"
                        :key="i"
                        class="absolute inset-y-0"
                        :class="
                            phase.label === 'Middleware and controller'
                                ? 'bg-(--lens-link)/45'
                                : 'bg-(--lens-line-strong)'
                        "
                        :style="{ left: `${pct(phase.start)}%`, width: `${Math.max(pct(phase.ms), 0.3)}%` }"
                        :title="`${PHASE_NAME[phase.label] ?? phase.label} ${ms(phase.ms)}`"
                    ></div>
                </div>
                <div class="relative mt-1 h-3.5 text-ld-2xs text-faint font-mono">
                    <span
                        v-for="tick in ticks"
                        :key="tick.f"
                        class="absolute whitespace-nowrap"
                        :style="{
                            left: `${tick.f * 100}%`,
                            transform: tick.f === 1 ? 'translateX(-100%)' : tick.f === 0 ? 'none' : 'translateX(-50%)'
                        }"
                        >{{ tick.f === 0 ? '0' : ms(tick.ms) }}</span
                    >
                </div>
            </div>
            <div class="w-14 sm:w-16 shrink-0"></div>
        </div>

        <div
            ref="scroller"
            class="relative flex-1 overflow-auto"
            :style="{ minHeight: `${Math.min(Math.max(rows.length, 1), MIN_ROWS) * ROW}px` }"
            @scroll.passive="scrollTop = ($event.target as HTMLElement).scrollTop"
        >
            <div
                v-if="!rows.length"
                class="px-3.5 py-8 text-center text-xs text-faint"
            >
                No entries match the filter.
            </div>
            <div
                v-else
                class="relative"
                :style="{ height: `${rows.length * ROW}px` }"
            >
                <div
                    v-for="(row, i) in visible"
                    :key="row.key"
                    class="absolute inset-x-0 flex items-center cursor-pointer px-3 sm:px-3.5 text-xs"
                    :class="
                        row.span && selectedId === row.span.id ? 'bg-(--lens-selected)' : 'hover:bg-(--lens-raised)'
                    "
                    :style="{ top: `${(first + i) * ROW}px`, height: `${ROW}px` }"
                    :data-span="row.span?.id ?? row.group?.[0].id"
                    :title="rowTitle(row)"
                    role="button"
                    tabindex="-1"
                    :aria-expanded="row.group ? false : undefined"
                    :aria-current="row.span && selectedId === row.span.id ? 'true' : undefined"
                    @click="onRow(row, $event)"
                    @keydown.enter.space.prevent="onRow(row)"
                >
                    <div class="flex w-36 sm:w-64 shrink-0 min-w-0 items-center gap-2 pr-2.5">
                        <span
                            class="size-1.5 shrink-0 rounded-full"
                            :class="COLOR[(row.span ?? row.group![0]).kind]"
                        ></span>
                        <span
                            v-if="row.group && !row.repeat"
                            class="truncate font-mono text-muted"
                            >{{ row.group.length }} {{ PLURAL[row.group[0].kind] }}</span
                        >
                        <span
                            v-else
                            class="truncate font-mono"
                            :class="
                                (row.span ?? row.group![0]).status === 'err' ? 'text-error' : 'text-(--lens-strong)'
                            "
                            ><span
                                v-if="spanName(row.span ?? row.group![0]).verb"
                                class="text-faint"
                                >{{ `${spanName(row.span ?? row.group![0]).verb} ` }}</span
                            >{{ spanName(row.span ?? row.group![0]).name }}</span
                        >
                        <span
                            v-if="row.repeat"
                            class="shrink-0 rounded-md bg-(--lens-raised) px-1.5 font-mono font-medium text-ld-2xs text-muted"
                            >×{{ row.group!.length }}</span
                        >
                    </div>
                    <div class="relative h-full flex-1 min-w-0">
                        <i
                            v-for="f in [25, 50, 75]"
                            :key="f"
                            class="absolute inset-y-0 w-px bg-(--lens-divider)"
                            :style="{ left: `${f}%` }"
                        ></i>
                        <template v-if="row.span">
                            <span
                                v-if="row.span.d > 0"
                                class="absolute top-1/2 h-2 min-w-[3px] -translate-y-1/2 rounded-xs"
                                :class="[
                                    COLOR[row.span.kind],
                                    row.span.status === 'err'
                                        ? 'ring-1 ring-(--lens-error)'
                                        : row.span.status === 'warn'
                                          ? 'ring-1 ring-(--lens-warn)'
                                          : ''
                                ]"
                                :style="{ left: `${pct(row.span.t)}%`, width: `${pct(row.span.d)}%` }"
                            ></span>
                            <span
                                v-else
                                class="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                                :class="[
                                    COLOR[row.span.kind],
                                    row.span.status === 'err' ? 'ring-1 ring-(--lens-error)' : ''
                                ]"
                                :style="{ left: `${pct(row.span.t)}%` }"
                            ></span>
                        </template>
                        <template v-else-if="row.group">
                            <span
                                v-for="member in row.group"
                                :key="member.id"
                                class="absolute top-1/2 -translate-y-1/2"
                                :class="[
                                    COLOR[member.kind],
                                    member.d > 0
                                        ? 'h-2 min-w-[3px] rounded-xs'
                                        : 'size-1.5 -translate-x-1/2 rounded-full'
                                ]"
                                :style="
                                    member.d > 0
                                        ? { left: `${pct(member.t)}%`, width: `${pct(member.d)}%` }
                                        : { left: `${pct(member.t)}%` }
                                "
                            ></span>
                        </template>
                    </div>
                    <div
                        class="w-14 sm:w-16 shrink-0 text-right font-mono tabular-nums"
                        :class="row.span?.status === 'warn' && row.span.d > 0 ? 'text-(--lens-warn)' : 'text-muted'"
                    >
                        {{
                            row.span
                                ? row.span.d > 0
                                    ? ms(row.span.d)
                                    : ''
                                : groupTotal(row.group!) > 0
                                  ? ms(groupTotal(row.group!))
                                  : ''
                        }}
                    </div>
                </div>
            </div>
        </div>
        <div
            v-if="hasOverflow"
            class="shrink-0 border-t border-(--lens-divider) bg-(--lens-inset)/60 text-xs text-muted"
            data-lens-part="span-overflow"
        >
            <button
                v-if="overflowShapes.length"
                type="button"
                class="flex w-full items-center justify-between gap-2 px-3 sm:px-3.5 py-1.5 text-left hover:bg-(--lens-raised) cursor-pointer"
                :aria-expanded="overflowOpen"
                @click="overflowOpen = !overflowOpen"
            >
                <span>
                    <template v-if="overflowQueries > 0">
                        +{{ overflowQueries }} more {{ overflowQueries === 1 ? 'query' : 'queries' }} not
                        recorded<template v-if="overflowQueryMs > 0"> · {{ ms(overflowQueryMs) }}</template>
                    </template>
                    <template v-if="extraOverflow.length">
                        <template v-if="overflowQueries > 0"> · </template>{{ extraOverflow.join(' · ') }} not recorded
                    </template>
                </span>
                <span class="shrink-0 font-mono text-ld-2xs text-faint">
                    {{
                        overflowOpen
                            ? 'Hide shapes'
                            : `${overflowShapes.length} ${overflowShapes.length === 1 ? 'shape' : 'shapes'}`
                    }}
                </span>
            </button>
            <div
                v-else
                class="px-3 sm:px-3.5 py-1.5 text-faint"
            >
                <template v-if="overflowQueries > 0">
                    +{{ overflowQueries }} more {{ overflowQueries === 1 ? 'query' : 'queries' }} not recorded<template
                        v-if="overflowQueryMs > 0"
                    >
                        · {{ ms(overflowQueryMs) }}</template
                    >
                </template>
                <template v-if="extraOverflow.length">
                    <template v-if="overflowQueries > 0"> · </template>{{ extraOverflow.join(' · ') }} not recorded
                </template>
            </div>
            <div
                v-if="overflowOpen && overflowShapes.length"
                class="max-h-36 overflow-auto border-t border-(--lens-divider) divide-y divide-(--lens-divider)"
            >
                <div
                    v-for="(shape, i) in overflowShapes"
                    :key="i"
                    class="flex items-center gap-2 px-3 sm:px-3.5 py-1 font-mono text-ld-xs"
                    :title="shape.sql"
                >
                    <span class="shrink-0 text-(--lens-warn)">{{ shape.count }}×</span>
                    <span class="min-w-0 flex-1 truncate text-(--lens-strong)">{{ shortSql(shape.sql) }}</span>
                    <span class="shrink-0 tabular-nums text-muted">{{ ms(shape.ms) }}</span>
                </div>
            </div>
        </div>

        <div
            v-if="selected && place"
            class="fixed z-50 overflow-auto rounded-lg border border-(--lens-line-strong) shadow-xl"
            :style="{
                left: `${place.left}px`,
                top: place.top !== undefined ? `${place.top}px` : 'auto',
                bottom: place.bottom !== undefined ? `${place.bottom}px` : 'auto',
                maxHeight: `${place.maxHeight}px`,
                width: `min(${POP_WIDTH}px, calc(100vw - 16px))`
            }"
        >
            <SpanDetail
                :span="selected"
                :spans="spans"
                :total="total"
                @select="select($event)"
                @close="select(null)"
                @goto="emit('goto', $event)"
            />
        </div>
    </div>
</template>
