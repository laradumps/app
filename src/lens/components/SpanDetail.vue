<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { relatedOf, SPAN_KIND_LABEL, type Span } from '../spans';

const props = defineProps<{ span: Span; spans: Span[]; total: number }>();
const emit = defineEmits<{
    (e: 'select', id: number): void;
    (e: 'close'): void;
    (e: 'goto', tab: string): void;
}>();

const ms = (value: number) =>
    value >= 1000
        ? `${(value / 1000).toFixed(2)} s`
        : value < 1
          ? `${Math.round(value * 1000)} μs`
          : `${value.toFixed(value < 10 ? 1 : 0)} ms`;

const SQL_PREVIEW = 240;
const fullSql = ref(false);
watch(
    () => props.span.id,
    () => (fullSql.value = false)
);
const sqlLong = computed(() => String(props.span.detail.sql ?? '').length > SQL_PREVIEW);
const sqlShown = computed(() => {
    const sql = String(props.span.detail.sql ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    return fullSql.value || sql.length <= SQL_PREVIEW ? sql : `${sql.slice(0, SQL_PREVIEW)}…`;
});
const related = computed(() => relatedOf(props.span, props.spans));
const share = computed(() =>
    props.total > 0 && props.span.d > 0 ? `${((props.span.d / props.total) * 100).toFixed(1)} %` : '—'
);
const crumb = computed(
    () => ['Request', props.span.phase, SPAN_KIND_LABEL[props.span.kind]].filter(Boolean) as string[]
);
const d = computed(() => props.span.detail as Record<string, any>);
const rows = computed<[string, string][]>(() => {
    const x = d.value;
    const pick = (pairs: [string, unknown][]) =>
        pairs
            .filter(([, v]) => v !== null && v !== undefined && v !== '')
            .map(([k, v]) => [k, String(v)] as [string, string]);
    switch (props.span.kind) {
        case 'query':
            return pick([
                ['Connection', x.connection],
                ['Eloquent', x.eloquent ? 'yes' : null]
            ]);
        case 'http':
            return pick([
                ['Method', x.method],
                ['URL', x.url],
                ['Status', x.status],
                ['Response', x.size !== null ? `${x.size} B` : null]
            ]);
        case 'cache':
            return pick([
                ['Operation', x.op],
                ['Key', x.key],
                ['Store', x.store],
                ['Expiration', x.expiration]
            ]);
        case 'mail':
            return pick([
                ['Subject', x.subject],
                ['To', Array.isArray(x.to) ? x.to.join(', ') : x.to]
            ]);
        case 'custom':
            return [];
        default:
            return (x.cells as string[]).map(
                (cell, i) => [String((x.columns as string[])[i] ?? `#${i + 1}`), cell] as [string, string]
            );
    }
});
const extra = computed(() => {
    const value = d.value.detail;
    if (value === null || value === undefined) return '';
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return text.length > 1200 ? `${text.slice(0, 1200)}…` : text;
});
const exact = computed(() =>
    props.span.kind === 'event' || props.span.kind === 'view' || props.span.kind === 'notification'
        ? d.value.exact === true
        : true
);
</script>

<template>
    <aside
        class="flex w-full flex-col bg-(--lens-popover) text-xs"
        data-lens-part="span-detail"
    >
        <header class="sticky top-0 z-10 flex items-start gap-2 border-b border-line bg-(--lens-popover) px-3 py-2">
            <h4
                class="m-0 line-clamp-2 flex-1 break-all font-mono text-ld-md font-semibold text-(--lens-strong)"
                :title="span.label"
            >
                {{ span.label }}
            </h4>
            <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-muted hover:text-(--lens-strong) hover:bg-(--lens-raised) cursor-pointer shrink-0"
                title="Close (Esc)"
                aria-label="Close detail"
                @click="emit('close')"
            >
                <svg
                    class="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                >
                    <path d="M6 6l12 12M18 6L6 18" />
                </svg>
            </button>
        </header>

        <div class="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2 text-faint">
            <template
                v-for="(part, i) in crumb"
                :key="i"
            >
                <span :class="i === crumb.length - 1 ? 'text-(--lens-strong)' : ''">{{ part }}</span>
                <span v-if="i < crumb.length - 1">›</span>
            </template>
        </div>

        <div class="grid grid-cols-3 gap-px border-b border-line bg-(--lens-line)">
            <div class="bg-(--lens-popover) px-3 py-2">
                <b class="block text-sm font-semibold font-mono text-(--lens-strong)">{{
                    span.d > 0 ? ms(span.d) : 'marker'
                }}</b
                ><span class="text-ld-xs text-muted">Duration</span>
            </div>
            <div class="bg-(--lens-popover) px-3 py-2">
                <b class="block text-sm font-semibold font-mono text-(--lens-strong)">+{{ ms(span.t) }}</b
                ><span class="text-ld-xs text-muted">Start</span>
            </div>
            <div class="bg-(--lens-popover) px-3 py-2">
                <b class="block text-sm font-semibold font-mono text-(--lens-strong)">{{ share }}</b
                ><span class="text-ld-xs text-muted">Of request</span>
            </div>
        </div>

        <section class="border-b border-line px-3 py-2.5">
            <h5 class="m-0 mb-1.5 text-ld-xs font-medium text-muted">{{ SPAN_KIND_LABEL[span.kind] }}</h5>
            <pre
                v-if="span.kind === 'query'"
                class="m-0 whitespace-pre-wrap break-words rounded-md border border-line bg-(--lens-inset) p-2 font-mono"
                >{{ sqlShown }}</pre>
            <button
                v-if="span.kind === 'query' && sqlLong"
                type="button"
                class="mt-1.5 cursor-pointer text-(--lens-link) hover:underline"
                @click="fullSql = !fullSql"
            >
                {{ fullSql ? 'Show less' : 'Show full SQL' }}
            </button>
            <dl
                v-if="rows.length"
                class="m-0 mt-2 grid grid-cols-1 sm:grid-cols-[6rem_1fr] gap-x-2 gap-y-1"
            >
                <template
                    v-for="[k, v] in rows"
                    :key="k"
                >
                    <dt class="text-faint">{{ k }}</dt>
                    <dd class="m-0 break-words font-mono text-(--lens-strong)">{{ v }}</dd>
                </template>
            </dl>
            <pre
                v-if="extra"
                class="m-0 mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-(--lens-inset) p-2 font-mono"
                >{{ extra }}</pre>
            <p
                v-if="!exact"
                class="m-0 mt-2 text-faint"
            >
                Approximate start (older package version).
            </p>
            <p
                v-if="span.status === 'warn' && span.kind === 'query'"
                class="m-0 mt-2 text-(--lens-warn)"
            >
                Slow query.
            </p>
            <p
                v-if="span.status === 'err'"
                class="m-0 mt-2 text-(--lens-error)"
            >
                Error response.
            </p>
        </section>

        <section
            v-if="span.source"
            class="border-b border-line px-3 py-2.5"
        >
            <h5 class="m-0 mb-1 text-ld-xs font-medium text-muted">Origin</h5>
            <span class="font-mono break-all text-(--lens-strong)">{{ span.source }}</span>
        </section>

        <section class="px-3 py-2.5">
            <h5 class="m-0 mb-1.5 text-ld-xs font-medium text-muted">Related</h5>
            <ul class="m-0 list-none p-0">
                <li
                    v-for="(r, i) in related"
                    :key="i"
                    class="flex items-baseline gap-2 border-b border-dashed border-(--lens-divider) py-1 last:border-0"
                >
                    <small class="w-12 shrink-0 text-faint">{{ r.hint }}</small>
                    <a
                        class="min-w-0 flex-1 cursor-pointer truncate text-(--lens-link) hover:underline"
                        :title="r.label"
                        @click="
                            r.spanId !== undefined ? emit('select', r.spanId) : r.tab ? emit('goto', r.tab) : undefined
                        "
                        >{{ r.label }}</a
                    >
                </li>
            </ul>
        </section>
    </aside>
</template>
