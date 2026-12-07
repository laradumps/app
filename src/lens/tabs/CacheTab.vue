<script setup lang="ts">
import { computed } from 'vue';
import DumpValue from '@ui/dumps/DumpValue.vue';

export type CacheRow = {
    id: string;
    op: string;
    key: string;
    store: string;
    value?: unknown;
    expiration?: number | null;
    source: string;
};

const props = defineProps<{ rows: CacheRow[] }>();

const OP_CLASS: Record<string, string> = {
    hit: 'bg-(--lens-post-soft) text-(--lens-post) ring-(--lens-post-ring)',
    missed: 'bg-(--lens-warn-soft) text-(--lens-warn) ring-(--lens-warn-ring)',
    set: 'bg-(--lens-get-soft) text-(--lens-get) ring-(--lens-get-ring)',
    forget: 'bg-(--lens-error-soft) text-(--lens-error) ring-(--lens-error-ring)'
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
    <div class="h-full overflow-auto p-3 sm:p-4 space-y-2.5 text-ld-md">
        <div
            v-if="rows.length"
            class="flex flex-wrap items-center gap-3 text-xs text-muted"
        >
            <span
                v-for="(n, op) in totals"
                :key="op"
                ><span class="font-mono font-semibold text-(--lens-strong) tabular-nums">{{ n }}</span> {{ op }}</span
            >
            <span
                v-if="hitRate !== null"
                class="ml-auto font-mono"
                >hit rate <span class="font-semibold text-(--lens-strong) tabular-nums">{{ hitRate }}%</span></span
            >
        </div>
        <div
            v-if="rows.length"
            class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
        >
            <details
                v-for="r in rows"
                :key="r.id"
                class="group text-xs"
            >
                <summary
                    class="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 cursor-pointer list-none hover:bg-(--lens-raised)"
                >
                    <span
                        class="shrink-0 w-13 text-center px-1.5 py-px rounded-md ring-1 ring-inset font-mono text-ld-2xs font-medium"
                        :class="OP_CLASS[r.op] ?? 'text-muted ring-line'"
                        >{{ r.op }}</span
                    >
                    <span
                        class="font-mono font-medium text-(--lens-strong) truncate flex-1 min-w-0"
                        :title="r.key"
                        >{{ r.key }}</span
                    >
                    <span
                        v-if="r.store"
                        class="font-mono text-muted"
                        >{{ r.store }}</span
                    >
                    <span
                        v-if="r.expiration"
                        class="font-mono text-muted tabular-nums"
                        >{{ r.expiration }}s</span
                    >
                    <span
                        v-if="r.source"
                        class="shrink-0 font-mono text-ld-xs text-faint"
                        >{{ r.source }}</span
                    >
                    <span
                        v-if="r.value !== undefined"
                        class="shrink-0 text-faint transition-transform group-open:rotate-90"
                        aria-hidden="true"
                        >›</span
                    >
                </summary>
                <div
                    v-if="r.value !== undefined"
                    class="px-3 pb-2.5 font-mono text-xs overflow-auto"
                >
                    <DumpValue :value="r.value" />
                </div>
            </details>
        </div>
        <p
            v-else
            class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted"
        >
            No cache operations recorded. Enable <code class="font-mono">lens.observers.cache</code> in laradumps.yaml.
        </p>
    </div>
</template>
