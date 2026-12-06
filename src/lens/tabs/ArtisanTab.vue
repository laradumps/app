<script setup lang="ts">
import DumpValue from '@ui/dumps/DumpValue.vue';

export type ArtisanRow = {
    id: string;
    kind: 'command' | 'schedule';
    command: string;
    exitCode: number | null;
    detail: string;
    arguments?: unknown;
    options?: unknown;
    output?: string;
    source: string;
};

defineProps<{ rows: ArtisanRow[] }>();
</script>

<template>
    <div class="h-full overflow-auto p-3.5 text-ld-md">
        <div v-if="rows.length" class="rounded-lg border border-line divide-y divide-(--lens-divider) overflow-hidden">
            <details v-for="r in rows" :key="r.id" class="text-xs" :class="r.exitCode ? 'bg-error/6' : ''">
                <summary class="flex items-center gap-2.5 px-3 py-2 cursor-pointer list-none">
                    <span class="shrink-0 px-1.5 py-0.5 rounded font-mono text-ld-2xs font-semibold uppercase bg-(--lens-inset) text-muted">{{ r.kind }}</span>
                    <span class="font-mono font-semibold text-(--lens-strong) truncate" :title="r.command">{{ r.command }}</span>
                    <span v-if="r.detail" class="font-mono text-muted truncate">{{ r.detail }}</span>
                    <span
                        v-if="r.exitCode !== null"
                        class="ml-auto shrink-0 px-1.5 py-0.5 rounded font-mono text-ld-2xs font-semibold"
                        :class="r.exitCode === 0 ? 'bg-(--lens-post)/15 text-(--lens-post)' : 'bg-error/15 text-error'"
                        >exit {{ r.exitCode }}</span
                    >
                    <span v-if="r.source" class="shrink-0 font-mono text-ld-xs text-(--lens-faint)" :class="r.exitCode === null ? 'ml-auto' : ''">{{ r.source }}</span>
                </summary>
                <div class="px-3 pb-2.5 space-y-1.5 font-mono text-xs overflow-auto">
                    <div v-if="r.arguments !== undefined"><span class="text-muted">arguments</span> <DumpValue :value="r.arguments" /></div>
                    <div v-if="r.options !== undefined"><span class="text-muted">options</span> <DumpValue :value="r.options" /></div>
                    <pre v-if="r.output" class="whitespace-pre-wrap break-words text-(--lens-strong)">{{ r.output }}</pre>
                </div>
            </details>
        </div>
        <p v-else class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted">No Artisan command or scheduled task ran here. Turn on <code>lens.observers.commands</code> or <code>lens.observers.scheduled_commands</code> in laradumps.yaml to record them.</p>
    </div>
</template>
