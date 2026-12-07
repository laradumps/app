<script setup lang="ts">
import type { RequestRecord } from '../request-tree';
import { computed, ref } from 'vue';
import { ArrowPathIcon, CheckIcon, InformationCircleIcon, XMarkIcon } from '@heroicons/vue/20/solid';
import { jobHorizonUrl } from '../horizon';
import { hasDump, jobDuration, jobStatusClasses, logTime, requestLabel, type DataTab, type LensJob } from '../records';

const props = defineProps<{
    jobs: LensJob[];
    requests: RequestRecord[];
    selectedId: string | null;
    counts: Record<string, Partial<Record<string, number>>>;
}>();
const emit = defineEmits<{ (e: 'open', recordId: string, tab: DataTab): void }>();

const RECORD_TABS: { tab: DataTab; one: string; many: string }[] = [
    { tab: 'queries', one: 'query', many: 'queries' },
    { tab: 'dumps', one: 'dump', many: 'dumps' },
    { tab: 'mail', one: 'mail', many: 'mails' },
    { tab: 'logs', one: 'log', many: 'logs' },
    { tab: 'jobs', one: 'job', many: 'jobs' }
];

const STATUSES = ['Queued', 'Processing', 'Processed', 'Failed'];
const STATUS_ICONS: Record<string, unknown> = {
    Queued: InformationCircleIcon,
    Processing: ArrowPathIcon,
    Processed: CheckIcon,
    Failed: XMarkIcon
};
const statusFilter = ref<string | null>(null);
const statusCounts = computed(() =>
    props.jobs.reduce<Record<string, number>>((acc, job) => ({ ...acc, [job.status]: (acc[job.status] ?? 0) + 1 }), {})
);
const visibleStatuses = computed(() =>
    STATUSES.filter((s) => (statusCounts.value[s] ?? 0) > 0 || statusFilter.value === s)
);
const shownJobs = computed(() =>
    (statusFilter.value ? props.jobs.filter((job) => job.status === statusFilter.value) : props.jobs).toReversed()
);
const toggleStatus = (status: string) => (statusFilter.value = statusFilter.value === status ? null : status);

const isSelected = (job: LensJob) => job.record_id !== null && job.record_id === props.selectedId;
const recordLinks = (job: LensJob) => {
    const counts = job.record_id ? props.counts[job.record_id] : undefined;
    if (!counts) return [];
    return RECORD_TABS.filter((t) => counts[t.tab]).map((t) => ({
        tab: t.tab,
        label: `${counts[t.tab]} ${counts[t.tab] === 1 ? t.one : t.many}`
    }));
};
</script>

<template>
    <div class="h-full overflow-auto flex flex-col">
        <div
            v-if="jobs.length && visibleStatuses.length"
            class="sticky top-0 z-10 flex flex-wrap gap-1.5 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <button
                v-for="status in visibleStatuses"
                :key="status"
                type="button"
                class="px-2 py-0.5 rounded-md border text-ld-xs font-medium tabular-nums cursor-pointer transition-colors"
                :class="
                    statusFilter === status
                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                        : 'border-line text-muted hover:text-(--lens-strong)'
                "
                :aria-pressed="statusFilter === status"
                @click="toggleStatus(status)"
            >
                {{ status }} ({{ statusCounts[status] ?? 0 }})
            </button>
        </div>
        <details
            v-for="job in shownJobs"
            :key="`${job.request_id}-${job.key}`"
            class="group border-b border-(--lens-divider) text-xs border-l-2"
            :class="isSelected(job) ? 'border-l-(--lens-accent) bg-(--lens-selected)' : 'border-l-transparent'"
            :open="isSelected(job) || undefined"
        >
            <summary
                class="flex flex-wrap sm:flex-nowrap items-start gap-2 px-3 sm:px-4 py-2 cursor-pointer list-none hover:bg-(--lens-inset)"
            >
                <component
                    :is="STATUS_ICONS[job.status]"
                    v-if="STATUS_ICONS[job.status]"
                    class="mt-0.5 size-3.5 shrink-0"
                    :class="[
                        jobStatusClasses(job.status).text,
                        job.status === 'Processing' && 'animate-spin [animation-duration:2s]'
                    ]"
                    aria-hidden="true"
                />
                <span
                    v-else
                    class="mt-1.5 w-1.5 h-1.5 shrink-0 rounded-full"
                    :class="jobStatusClasses(job.status).dot"
                ></span>
                <span
                    class="shrink-0 font-medium text-ld-xs"
                    :class="jobStatusClasses(job.status).text"
                    :title="job.status === 'Queued' ? 'Waiting for queue worker' : undefined"
                    >{{ job.status }}</span
                >
                <span class="min-w-0 flex-1 basis-full sm:basis-auto order-last sm:order-none">
                    <span class="block font-mono break-all text-(--lens-strong)">{{ job.name }}</span>
                    <span
                        v-if="job.exception"
                        class="block text-(--lens-error) font-mono truncate"
                        :title="job.exception"
                        >{{ job.exception }}</span
                    >
                    <span
                        v-if="isSelected(job) || recordLinks(job).length || jobHorizonUrl(job)"
                        class="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-ld-xs text-muted"
                    >
                        <span v-if="isSelected(job)">queued by {{ requestLabel(requests, job.request_id) }}</span>
                        <template v-else>
                            <button
                                v-for="link in recordLinks(job)"
                                :key="link.tab"
                                type="button"
                                class="font-mono text-(--lens-link) hover:underline cursor-pointer tabular-nums"
                                :title="`Open worker ${link.tab}`"
                                @click.stop.prevent="job.record_id && emit('open', job.record_id, link.tab)"
                            >
                                {{ link.label }}
                            </button>
                        </template>
                        <a
                            v-if="jobHorizonUrl(job)"
                            :href="jobHorizonUrl(job)!"
                            target="_blank"
                            rel="noopener"
                            class="text-muted hover:text-(--lens-strong) hover:underline"
                            title="Open job in Horizon"
                            @click.stop
                            >Horizon ↗</a
                        >
                    </span>
                </span>
                <span class="ml-auto shrink-0 font-mono text-ld-xs text-muted tabular-nums">
                    <template v-if="jobDuration(job)">{{ jobDuration(job) }} · </template
                    >{{ logTime(job.queued_at ?? job.started_at) }}
                </span>
                <span
                    class="shrink-0 text-faint transition-transform group-open:rotate-90"
                    aria-hidden="true"
                    >›</span
                >
            </summary>
            <div class="pr-3 sm:pr-4 pb-2.5 pl-4 sm:pl-7 space-y-2">
                <div
                    v-if="job.exception"
                    class="font-mono text-(--lens-error) break-all"
                >
                    {{ job.exception }}
                </div>
                <div
                    v-if="hasDump(job.dump)"
                    v-safe-html="job.dump"
                ></div>
            </div>
        </details>
        <slot name="tail" />
    </div>
</template>
