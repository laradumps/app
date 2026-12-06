<script setup lang="ts">
import { computed } from 'vue';
import DumpValue from '@ui/dumps/DumpValue.vue';

export type CacheRow = { id: string; op: string; key: string; store: string; value?: unknown; expiration?: number | null; source: string };

const props = defineProps<{ rows: CacheRow[] }>();

const OP_CLASS: Record<string, string> = {
    hit: 'bg-(--lens-post)/15 text-(--lens-post)',
    missed: 'bg-(--lens-accent)/15 text-(--lens-accent)',
    set: 'bg-(--lens-get)/15 text-(--lens-get)',
    forget: 'bg-error/15 text-error'
};

const totals = computed(() => {
    const out: Record<string, number> = {};
    for (const r of props.rows) out[r.op] = (out[r.op] ?? 0) + 1;
    return out;
});
const hitRate = computed(() => {
    const reads = (totals.value.hit ?? 0) + (totals.value.missed ?? 0);
    return reads ? Math.round(((totals.value.hit ?? 0) / reads) * 100) : null;
});
</script>

<template>
    <div class="h-full overflow-auto p-3.5 space-y-2.5 text-ld-md">
        <div class="flex items-center gap-3 text-xs text-muted">
            <span v-for="(n, op) in totals" :key="op"><span class="font-semibold text-(--lens-strong) tabular-nums">{{ n }}</span> {{ op }}</span>
            <span v-if="hitRate !== null" class="ml-auto">hit rate <span class="font-semibold text-(--lens-strong) tabular-nums">{{ hitRate }}%</span></span>
        </div>
        <div v-if="rows.length" class="rounded-lg border border-line divide-y divide-(--lens-divider) overflow-hidden">
            <details v-for="r in rows" :key="r.id" class="group text-xs">
                <summary class="flex items-center gap-2.5 px-3 py-2 cursor-pointer list-none">
                    <span class="shrink-0 w-12 text-center px-1.5 py-0.5 rounded font-mono text-ld-2xs font-semibold uppercase" :class="OP_CLASS[r.op] ?? 'text-muted'">{{ r.op }}</span>
                    <span class="font-mono font-semibold text-(--lens-strong) truncate" :title="r.key">{{ r.key }}</span>
                    <span v-if="r.store" class="font-mono text-muted">{{ r.store }}</span>
                    <span v-if="r.expiration" class="font-mono text-muted">{{ r.expiration }}s</span>
                    <span v-if="r.source" class="ml-auto shrink-0 font-mono text-ld-xs text-(--lens-faint)">{{ r.source }}</span>
                </summary>
                <div v-if="r.value !== undefined" class="px-3 pb-2.5 font-mono text-xs overflow-auto">
                    <DumpValue :value="r.value" />
                </div>
            </details>
        </div>
        <p v-else class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted">No cache reads or writes on this request. Turn on <code>lens.observers.cache</code> in laradumps.yaml to record them.</p>
    </div>
</template>
