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
    <div class="h-full overflow-auto p-3 sm:p-4 text-ld-md">
        <div
            v-if="rows.length"
            class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
        >
            <details
                v-for="r in rows"
                :key="r.id"
                class="group text-xs"
                :class="r.exitCode ? 'bg-(--lens-error-soft)/35' : ''"
            >
                <summary
                    class="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 cursor-pointer list-none hover:bg-(--lens-raised)"
                >
                    <span
                        class="shrink-0 px-1.5 py-px rounded-md ring-1 ring-inset ring-line font-mono text-ld-2xs font-medium text-muted"
                        >{{ r.kind }}</span
                    >
                    <span
                        class="font-mono font-medium text-(--lens-strong) truncate flex-1 min-w-0"
                        :title="r.command"
                        >{{ r.command }}</span
                    >
                    <span
                        v-if="r.detail"
                        class="font-mono text-muted truncate"
                        >{{ r.detail }}</span
                    >
                    <span
                        v-if="r.exitCode !== null"
                        class="ml-auto shrink-0 px-1.5 py-px rounded-md ring-1 ring-inset font-mono text-ld-2xs font-medium"
                        :class="
                            r.exitCode === 0
                                ? 'bg-(--lens-post-soft) text-(--lens-post) ring-(--lens-post-ring)'
                                : 'bg-(--lens-error-soft) text-(--lens-error) ring-(--lens-error-ring)'
                        "
                        >exit {{ r.exitCode }}</span
                    >
                    <span
                        v-if="r.source"
                        class="shrink-0 font-mono text-ld-xs text-faint"
                        :class="r.exitCode === null ? 'ml-auto' : ''"
                        >{{ r.source }}</span
                    >
                    <span
                        class="shrink-0 text-faint transition-transform group-open:rotate-90"
                        aria-hidden="true"
                        >›</span
                    >
                </summary>
                <div class="px-3 pb-2.5 space-y-1.5 font-mono text-xs overflow-auto">
                    <div v-if="r.arguments !== undefined">
                        <span class="text-muted">arguments</span> <DumpValue :value="r.arguments" />
                    </div>
                    <div v-if="r.options !== undefined">
                        <span class="text-muted">options</span> <DumpValue :value="r.options" />
                    </div>
                    <pre
                        v-if="r.output"
                        class="whitespace-pre-wrap break-words text-(--lens-strong)"
                        >{{ r.output }}</pre>
                </div>
            </details>
        </div>
        <p
            v-else
            class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted"
        >
            No Artisan command or scheduled task ran. Enable <code class="font-mono">lens.observers.commands</code> or
            <code class="font-mono">lens.observers.scheduled_commands</code> in laradumps.yaml.
        </p>
    </div>
</template>
