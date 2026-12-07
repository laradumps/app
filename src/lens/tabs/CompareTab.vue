<script setup lang="ts">
import { computed, ref } from 'vue';
import { gitLabel, signed, timeMoved, type Comparison, type ShapeDiff, type ShapeKind } from '../compare';

const props = defineProps<{
    comparison: Comparison;
    copy: (cmp: Comparison) => Promise<boolean>;
}>();

const emit = defineEmits<{ (e: 'save-run'): void; (e: 'remove-baseline', key: string): void }>();

type Filter = 'all' | 'added' | 'removed' | 'slower';
const FILTERS: { id: Filter; label: string; kinds: ShapeKind[] }[] = [
    { id: 'all', label: 'All', kinds: ['added', 'more', 'slower', 'removed', 'fewer', 'same'] },
    { id: 'added', label: 'Added', kinds: ['added', 'more'] },
    { id: 'removed', label: 'Removed', kinds: ['removed', 'fewer'] },
    { id: 'slower', label: 'Slower', kinds: ['slower'] }
];

const filter = ref<Filter>('all');
const copied = ref<'idle' | 'copying' | 'done' | 'failed'>('idle');
const expandedSql = ref<string | null>(null);

const cmp = computed(() => props.comparison);
const b = computed(() => cmp.value.baseline);
const r = computed(() => cmp.value.run);

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n * 10) / 10} ms`);
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const tone = (delta: number, timed = false) =>
    timed && !cmp.value.showTime
        ? 'text-muted'
        : delta > 0
          ? 'text-error'
          : delta < 0
            ? 'text-(--lens-post)'
            : 'text-muted';

const metrics = computed(() => {
    const timeNote = cmp.value.cold ? 'reload to compare' : null;
    const timed = (label: string, before: number, after: number, format: (n: number) => string) => ({
        label,
        before: format(before),
        now: format(after),
        delta:
            timeNote ??
            (timeMoved(before, after) ? signed(after - before, label === 'Memory peak' ? '' : ' ms') : 'within noise'),
        tone: timeNote || !timeMoved(before, after) ? 'text-muted' : tone(after - before)
    });
    return [
        {
            label: 'Queries',
            before: String(b.value.queries),
            now: String(r.value.queries),
            delta: cmp.value.queries ? signed(cmp.value.queries) : 'same',
            tone: tone(cmp.value.queries)
        },
        {
            label: 'N+1',
            before: String(b.value.n_plus_one),
            now: String(r.value.n_plus_one),
            delta:
                cmp.value.nPlusOne < 0 && r.value.n_plus_one === 0
                    ? 'fixed'
                    : cmp.value.nPlusOne
                      ? signed(cmp.value.nPlusOne)
                      : 'same',
            tone: tone(cmp.value.nPlusOne)
        },
        timed('Duration', b.value.duration_ms, r.value.duration_ms, ms),
        timed('Query time', b.value.query_ms, r.value.query_ms, ms),
        {
            ...timed('Memory peak', b.value.memory / 1048576, r.value.memory / 1048576, (n) => mb(n * 1048576)),
            delta: cmp.value.cold
                ? 'reload to compare'
                : Math.abs(r.value.memory - b.value.memory) < 104858
                  ? 'same'
                  : signed(Math.round((r.value.memory - b.value.memory) / 104857.6) / 10, ' MB')
        }
    ];
});

const phases = computed(() => {
    if (!cmp.value.showTime) return [];
    const scale = Math.max(...[...b.value.timeline, ...r.value.timeline].map((p) => p.start + p.ms), 1);
    const pct = (n: number) => `${(n / scale) * 100}%`;
    return r.value.timeline.map((phase) => {
        const before = b.value.timeline.find((p) => p.label === phase.label);
        return {
            label: phase.label,
            before: before ? ms(before.ms) : '—',
            now: ms(phase.ms),
            base: before ? { left: pct(before.start), width: pct(before.ms) } : null,
            cur: { left: pct(phase.start), width: pct(phase.ms) },
            worse: !!before && phase.ms > before.ms && timeMoved(before.ms, phase.ms)
        };
    });
});

const counts = computed(
    () =>
        Object.fromEntries(
            FILTERS.map((f) => [f.id, cmp.value.shapes.filter((d) => f.kinds.includes(d.kind)).length])
        ) as Record<Filter, number>
);
const rows = computed(() =>
    cmp.value.shapes.filter((d) => FILTERS.find((f) => f.id === filter.value)!.kinds.includes(d.kind))
);

const MARK: Record<ShapeKind, { sign: string; label: string; cls: string }> = {
    added: { sign: '+', label: 'Added', cls: 'text-error' },
    more: { sign: '↑', label: 'Runs more often', cls: 'text-error' },
    slower: { sign: '↑', label: 'Slower', cls: 'text-(--lens-warn)' },
    removed: { sign: '−', label: 'Removed', cls: 'text-(--lens-post)' },
    fewer: { sign: '↓', label: 'Runs less often', cls: 'text-(--lens-post)' },
    same: { sign: '=', label: 'Unchanged', cls: 'text-muted' }
};

const countLabel = (d: ShapeDiff) =>
    d.before?.count === d.after?.count
        ? `×${d.after?.count}`
        : `${d.before ? `×${d.before.count}` : '0'} → ${d.after ? `×${d.after.count}` : '0'}`;
const timeLabel = (d: ShapeDiff) => `${d.before ? ms(d.before.ms) : '0'} → ${d.after ? ms(d.after.ms) : '0'}`;
const source = (d: ShapeDiff) => {
    const s = d.after ?? d.before;
    return s?.file ? `${s.file.split(/[\\/]/).slice(-2).join('/')}:${s.line ?? ''}` : '';
};

const firstNPlusOne = computed(() => cmp.value.newNPlusOne[0] ?? null);

const copyMarkdown = async () => {
    copied.value = 'copying';
    copied.value = (await props.copy(cmp.value)) ? 'done' : 'failed';
    setTimeout(() => (copied.value = 'idle'), 2000);
};
</script>

<template>
    <div class="h-full overflow-auto text-ld-md">
        <div
            class="flex flex-wrap items-center gap-2 min-h-10 px-3 sm:px-4 py-2 border-b border-line bg-(--lens-inset) text-xs text-muted"
        >
            <span class="font-mono text-(--lens-strong) truncate max-w-full">{{ b.key }}</span>
            <span class="font-mono">{{ gitLabel(b.git) }} → {{ gitLabel(r.git) }}</span>
            <span>{{ cmp.cold ? 'first run (reload to time)' : 'warm run' }}</span>
            <div class="w-full sm:w-auto sm:ml-auto flex flex-wrap items-center gap-1.5">
                <button
                    type="button"
                    class="px-2 py-1 rounded-md border border-(--lens-error-ring) text-(--lens-error) hover:bg-(--lens-error-soft) font-medium cursor-pointer"
                    @click="emit('remove-baseline', b.key)"
                >
                    Remove baseline
                </button>
                <button
                    type="button"
                    class="px-2 py-1 rounded-md border border-(--lens-line-strong) font-medium cursor-pointer hover:text-(--lens-strong)"
                    @click="emit('save-run')"
                >
                    Save baseline
                </button>
                <button
                    type="button"
                    class="px-2 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) font-medium cursor-pointer"
                    data-lens-part="copy-markdown"
                    :disabled="copied === 'copying'"
                    @click="copyMarkdown"
                >
                    {{
                        copied === 'done'
                            ? 'Copied'
                            : copied === 'failed'
                              ? 'Failed'
                              : copied === 'copying'
                                ? 'Copying…'
                                : 'Copy Markdown'
                    }}
                </button>
            </div>
        </div>

        <div
            v-if="firstNPlusOne"
            role="alert"
            class="flex items-start gap-3 mx-3 sm:mx-4 mt-3 px-3.5 py-2.5 rounded-lg border border-(--lens-error-ring) bg-(--lens-error-soft)"
        >
            <svg
                class="w-4 h-4 shrink-0 mt-0.5 text-(--lens-error)"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
            >
                <path d="M12 3l10 18H2z" />
                <path d="M12 10v5M12 18h.01" />
            </svg>
            <div class="flex flex-col gap-0.5 min-w-0">
                <strong class="text-xs font-semibold text-(--lens-strong)"
                    >New N+1 on this branch · ×{{ firstNPlusOne.after?.count }}</strong
                >
                <span class="font-mono text-xs truncate text-(--lens-error)">{{ firstNPlusOne.sql }}</span>
                <span
                    v-if="source(firstNPlusOne)"
                    class="text-xs text-muted"
                    >from {{ source(firstNPlusOne) }}</span
                >
            </div>
            <span
                v-if="cmp.newNPlusOne.length > 1"
                class="ml-auto shrink-0 text-xs text-muted"
                >+{{ cmp.newNPlusOne.length - 1 }} more</span
            >
        </div>

        <div
            class="mx-3 sm:mx-4 mt-3 rounded-lg border border-line bg-(--lens-divider) grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-px overflow-hidden"
        >
            <div
                v-for="m in metrics"
                :key="m.label"
                class="flex flex-col gap-1 px-3 py-2.5 bg-base-100"
                data-lens-part="compare-metric"
            >
                <span class="text-xs text-muted">{{ m.label }}</span>
                <span class="flex flex-wrap items-baseline gap-x-1.5 font-mono">
                    <span class="text-xs text-faint">{{ m.before }} →</span>
                    <span class="text-sm sm:text-base font-semibold text-(--lens-strong) tabular-nums">{{
                        m.now
                    }}</span>
                    <span
                        class="text-xs font-medium"
                        :class="m.tone"
                        >{{ m.delta }}</span
                    >
                </span>
            </div>
        </div>

        <section
            v-if="phases.length"
            aria-label="Timeline"
            class="px-3 sm:px-4 pt-3 pb-3 border-b border-line"
        >
            <div class="flex flex-wrap items-center gap-3 mb-2 text-xs text-muted">
                <strong class="text-xs font-medium text-(--lens-strong)">Timeline</strong>
                <span class="flex items-center gap-1.5"
                    ><span class="w-3.5 h-1 rounded-xs bg-(--lens-line-strong)"></span>{{ b.name }}</span
                >
                <span class="flex items-center gap-1.5"
                    ><span class="w-3.5 h-1.5 rounded-xs bg-(--lens-link)"></span>this run</span
                >
            </div>
            <div
                v-for="p in phases"
                :key="p.label"
                class="grid grid-cols-1 sm:grid-cols-[minmax(8rem,12rem)_minmax(0,1fr)_8.5rem] gap-1 sm:gap-3 items-center py-1"
            >
                <span class="truncate text-xs text-(--lens-strong)">{{ p.label }}</span>
                <span class="flex flex-col gap-1">
                    <span class="relative h-1.5"
                        ><span
                            v-if="p.base"
                            class="absolute inset-y-0 rounded-xs min-w-0.5 bg-(--lens-line-strong)"
                            :style="p.base"
                        ></span
                    ></span>
                    <span class="relative h-1.5"
                        ><span
                            class="absolute inset-y-0 rounded-xs min-w-0.5"
                            :class="p.worse ? 'bg-(--lens-error)' : 'bg-(--lens-link)'"
                            :style="p.cur"
                        ></span
                    ></span>
                </span>
                <span class="sm:text-right font-mono text-xs text-muted tabular-nums"
                    >{{ p.before }} → <span class="text-(--lens-strong)">{{ p.now }}</span></span
                >
            </div>
        </section>

        <section aria-label="Query diff">
            <div
                class="flex flex-wrap items-center gap-2 min-h-10 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs text-muted"
            >
                <strong class="text-xs font-medium text-(--lens-strong)">Query diff</strong>
                <span class="font-mono tabular-nums">{{ b.queries }} → {{ r.queries }}</span>
                <div
                    class="sm:ml-auto flex flex-wrap gap-1"
                    role="group"
                    aria-label="Filter query changes"
                >
                    <button
                        v-for="f in FILTERS"
                        :key="f.id"
                        type="button"
                        class="px-2 py-0.5 rounded-md font-medium cursor-pointer transition-colors"
                        :class="
                            filter === f.id
                                ? 'bg-base-100 ring-1 ring-(--lens-line-strong) text-(--lens-strong)'
                                : 'hover:text-(--lens-strong)'
                        "
                        :aria-pressed="filter === f.id"
                        @click="filter = f.id"
                    >
                        {{ f.label }} {{ counts[f.id] }}
                    </button>
                </div>
            </div>
            <button
                v-for="d in rows"
                :key="d.sql"
                type="button"
                class="w-full grid grid-cols-[1.125rem_minmax(0,1fr)_auto] sm:grid-cols-[1.25rem_minmax(0,1fr)_auto_auto] gap-x-2.5 gap-y-1 items-start px-3 sm:px-4 py-2 border-b border-(--lens-divider) text-left font-mono text-ld-md hover:bg-(--lens-inset) cursor-pointer"
                data-lens-part="shape-diff"
                @click="expandedSql = expandedSql === d.sql ? null : d.sql"
            >
                <span
                    class="font-semibold pt-px"
                    :class="MARK[d.kind].cls"
                    :aria-label="MARK[d.kind].label"
                    :title="MARK[d.kind].label"
                    >{{ MARK[d.kind].sign }}</span
                >
                <span class="flex flex-col min-w-0">
                    <span
                        :class="[
                            d.kind === 'removed' ? 'text-muted line-through' : 'text-(--lens-strong)',
                            expandedSql === d.sql ? 'whitespace-pre-wrap break-all' : 'truncate'
                        ]"
                        :title="d.sql"
                        >{{ d.sql }}</span
                    >
                    <span
                        v-if="source(d)"
                        class="text-ld-xs text-muted truncate font-sans"
                        >{{ source(d)
                        }}<span
                            v-if="d.after?.n_plus_one"
                            class="text-(--lens-warn)"
                        >
                            · N+1</span
                        ></span
                    >
                </span>
                <span class="text-xs text-muted whitespace-nowrap tabular-nums">{{ countLabel(d) }}</span>
                <span class="hidden sm:inline text-xs text-right text-muted whitespace-nowrap tabular-nums">{{
                    timeLabel(d)
                }}</span>
            </button>
            <p
                v-if="!rows.length"
                class="px-3.5 py-4 text-xs text-muted"
            >
                No query shape differences.
            </p>
        </section>
    </div>
</template>
