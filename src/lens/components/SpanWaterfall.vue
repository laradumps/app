<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { filterSpans, shortSql, SPAN_KIND_LABEL, SPAN_KINDS, type Phase, type Span, type SpanKind } from '../spans';
import SpanDetail from './SpanDetail.vue';

type Row = { key: string; span?: Span; group?: Span[] };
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
    for (const span of shown.value) {
        const prev = run[run.length - 1];
        const joins =
            prev && prev.kind === span.kind && span.d <= small && prev.d <= small && span.t - (prev.t + prev.d) <= gap;
        if (!joins) flush();
        run.push(span);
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
const labelStyle = (span: Span) => {
    const from = pct(span.t);
    const to = pct(span.t + span.d);
    return from > 55
        ? { right: `calc(${100 - from}% + 6px)`, maxWidth: `calc(${from}% - 8px)` }
        : { left: `calc(${to}% + 6px)`, maxWidth: `calc(${100 - to}% - 8px)` };
};
const groupEnd = (group: Span[]) => pct(group[group.length - 1].t + group[group.length - 1].d);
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

        <div class="px-3 sm:px-3.5 pt-2 pb-1">
            <div
                class="relative h-5 rounded-xs overflow-hidden bg-(--lens-line-strong) text-center text-xs leading-5 text-(--lens-strong)"
            >
                <span class="absolute inset-y-0 left-0 w-1.5 bg-(--lens-faint)"></span>Total time {{ ms(end) }}
            </div>
            <div
                v-if="phaseBars.length"
                class="relative mt-1 h-5 rounded-xs overflow-hidden bg-(--lens-inset)"
            >
                <div
                    v-for="(phase, i) in phaseBars"
                    :key="i"
                    class="absolute inset-y-0 overflow-hidden whitespace-nowrap text-center text-xs leading-5 text-(--lens-accent-content)"
                    :class="phase.label === 'Middleware and controller' ? 'bg-(--lens-link)' : 'bg-(--lens-link)/45'"
                    :style="{ left: `${pct(phase.start)}%`, width: `${Math.max(pct(phase.ms), 0.3)}%` }"
                    :title="`${phase.label} ${ms(phase.ms)}`"
                >
                    {{ pct(phase.ms) > 12 ? `${PHASE_NAME[phase.label] ?? phase.label} ${ms(phase.ms)}` : '' }}
                </div>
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
                    >{{ ms(tick.ms) }}</span
                >
            </div>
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
                    class="absolute inset-x-0 cursor-pointer px-3 sm:px-3.5 text-xs"
                    :class="[
                        (first + i) % 2 ? '' : 'bg-(--lens-inset)/50',
                        row.span && selectedId === row.span.id ? 'bg-(--lens-selected)!' : 'hover:bg-(--lens-raised)'
                    ]"
                    :style="{ top: `${(first + i) * ROW}px`, height: `${ROW}px` }"
                    :data-span="row.span?.id ?? row.group?.[0].id"
                    role="button"
                    tabindex="-1"
                    :aria-expanded="row.group ? false : undefined"
                    :aria-current="row.span && selectedId === row.span.id ? 'true' : undefined"
                    @click="onRow(row, $event)"
                    @keydown.enter.space.prevent="onRow(row)"
                >
                    <div
                        v-if="row.span"
                        class="relative h-full"
                    >
                        <span
                            class="absolute top-1/2 h-3 min-w-[3px] -translate-y-1/2 rounded-xs"
                            :class="[
                                COLOR[row.span.kind],
                                row.span.status === 'err'
                                    ? 'ring-1 ring-(--lens-error)'
                                    : row.span.status === 'warn' && row.span.d > 0
                                      ? 'ring-1 ring-(--lens-warn)'
                                      : ''
                            ]"
                            :style="{ left: `${pct(row.span.t)}%`, width: `${pct(row.span.d)}%` }"
                        ></span>
                        <span
                            class="absolute top-1/2 flex -translate-y-1/2 items-baseline gap-1.5 overflow-hidden whitespace-nowrap"
                            :style="labelStyle(row.span)"
                        >
                            <span class="shrink-0 font-mono text-ld-2xs text-faint">{{
                                SPAN_KIND_LABEL[row.span.kind]
                            }}</span>
                            <span class="truncate font-mono text-(--lens-strong)">{{ row.span.label }}</span>
                            <span class="shrink-0 font-mono tabular-nums text-muted">{{
                                row.span.d > 0 ? ms(row.span.d) : `+${ms(row.span.t)}`
                            }}</span>
                        </span>
                    </div>
                    <div
                        v-else-if="row.group"
                        class="relative h-full"
                    >
                        <span
                            v-for="member in row.group"
                            :key="member.id"
                            class="absolute top-1/2 h-3 w-[3px] -translate-y-1/2 rounded-xs"
                            :class="COLOR[member.kind]"
                            :style="{ left: `${pct(member.t)}%` }"
                        ></span>
                        <span
                            class="absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-muted"
                            :style="{ left: `calc(${groupEnd(row.group)}% + 8px)` }"
                        >
                            {{ row.group.length }} {{ PLURAL[row.group[0].kind]
                            }}<template v-if="groupTotal(row.group) > 0"> · {{ ms(groupTotal(row.group)) }}</template>
                        </span>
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
