<script setup lang="ts">
import { computed } from 'vue';
import { hasDump, jobDuration, jobStatusClasses, requestLabel, type LensJob } from './records';
import type { RequestRecord } from './request-tree';

const props = defineProps<{ record: RequestRecord; job: LensJob | null; requests: RequestRecord[] }>();
defineEmits<{ select: [id: string] }>();

const status = computed(() => props.job?.status ?? (props.record.status >= 500 ? 'Failed' : 'Processed'));
const statusClasses = computed(() => jobStatusClasses(status.value));

const formatMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`);
</script>

<template>
    <details
        class="group shrink-0 text-xs border-b border-line"
        data-lens-part="job-card"
    >
        <summary class="flex items-center gap-2 px-3 sm:px-4 py-2 cursor-pointer list-none hover:bg-(--lens-inset)">
            <span
                class="w-1.5 h-1.5 shrink-0 rounded-full"
                :class="statusClasses.dot"
            ></span>
            <span
                class="shrink-0 lowercase text-ld-xs"
                data-lens-part="job-status"
                :class="statusClasses.text"
                >{{ status }}</span
            >
            <span
                class="min-w-0 truncate font-mono text-base-content"
                :title="record.path"
                >{{ record.path }}</span
            >
            <span class="hidden sm:inline shrink-0 text-muted">
                · queued by
                <button
                    v-if="record.parent && requests.some((r) => r.id === record.parent)"
                    type="button"
                    class="font-mono text-(--lens-strong) hover:text-(--lens-accent-text) hover:underline cursor-pointer"
                    @click.stop.prevent="$emit('select', record.parent)"
                >
                    {{ requestLabel(requests, record.parent) }}
                </button>
                <span v-else>an earlier request</span>
            </span>
            <span class="ml-auto shrink-0 text-muted tabular-nums">{{
                job ? jobDuration(job) : formatMs(record.duration_ms)
            }}</span>
            <span
                class="shrink-0 text-muted transition-transform group-open:rotate-90"
                aria-hidden="true"
                >›</span
            >
        </summary>
        <div class="pr-3 pb-3 pl-4 sm:pl-6 space-y-2 max-h-[min(16rem,40cqh)] overflow-auto">
            <div
                v-if="job?.exception"
                class="font-mono text-(--lens-error) break-all"
            >
                {{ job.exception }}
            </div>
            <div
                v-if="job && hasDump(job.dump)"
                v-safe-html="job.dump"
            ></div>
            <p
                v-else-if="job && !job.exception"
                class="text-muted"
            >
                No payload recorded for this job.
            </p>
            <p
                v-else-if="!job"
                class="text-muted"
            >
                Waiting for job record…
            </p>
        </div>
    </details>
</template>
