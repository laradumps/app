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
            v-if="jobs.length"
            class="sticky top-0 z-10 flex gap-1 px-3 py-1.5 border-b border-line bg-base-100 text-xs"
        >
            <button
                v-for="status in STATUSES"
                :key="status"
                type="button"
                class="px-1.5 rounded border tabular-nums"
                :class="
                    statusFilter === status
                        ? 'border-primary text-primary'
                        : 'border-line text-muted hover:border-primary'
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
            class="border-b border-line text-xs border-l-2"
            :class="isSelected(job) ? 'border-l-primary bg-primary/10' : 'border-l-transparent'"
            :open="isSelected(job) || undefined"
        >
            <summary class="flex items-start gap-2 px-3 py-1.5 cursor-pointer hover:bg-base-200">
                <component
                    :is="STATUS_ICONS[job.status]"
                    v-if="STATUS_ICONS[job.status]"
                    class="size-3.5 shrink-0"
                    :class="[
                        jobStatusClasses(job.status).text,
                        job.status === 'Processing' && 'animate-spin [animation-duration:2s]'
                    ]"
                    aria-hidden="true"
                />
                <span
                    v-else
                    class="mt-1 w-1.5 h-1.5 shrink-0 rounded-full"
                    :class="jobStatusClasses(job.status).dot"
                ></span>
                <span
                    class="w-20 shrink-0 uppercase font-semibold"
                    :class="jobStatusClasses(job.status).text"
                    :title="job.status === 'Queued' ? 'Waiting for a queue worker' : undefined"
                    >{{ job.status }}</span
                >
                <span class="min-w-0 flex-1">
                    <span class="block font-mono break-all">{{ job.name }}</span>
                    <span
                        v-if="job.exception"
                        class="block text-error/80 font-mono truncate"
                        :title="job.exception"
                        >{{ job.exception }}</span
                    >
                </span>
                <span
                    v-if="isSelected(job)"
                    class="shrink-0 text-muted"
                    >queued by {{ requestLabel(requests, job.request_id) }}</span
                >
                <button
                    v-for="link in isSelected(job) ? [] : recordLinks(job)"
                    :key="link.tab"
                    type="button"
                    class="shrink-0 px-1.5 rounded border border-line bg-base-200 hover:border-primary tabular-nums"
                    :title="`Open the ${link.tab} this job ran in the worker`"
                    @click.stop.prevent="job.record_id && emit('open', job.record_id, link.tab)"
                >
                    {{ link.label }}
                </button>
                <a
                    v-if="jobHorizonUrl(job)"
                    :href="jobHorizonUrl(job)!"
                    target="_blank"
                    rel="noopener"
                    class="shrink-0 px-1.5 rounded border border-line bg-base-200 hover:border-primary"
                    title="Open this job in Horizon"
                    @click.stop
                    >Horizon</a
                >
                <span
                    v-if="jobDuration(job)"
                    class="shrink-0 text-muted tabular-nums"
                    >{{ jobDuration(job) }}</span
                >
                <span class="shrink-0 text-muted tabular-nums">{{ logTime(job.queued_at ?? job.started_at) }}</span>
            </summary>
            <div class="pr-3 pb-2 pl-26 space-y-2">
                <div
                    v-if="job.exception"
                    class="font-mono text-error break-all"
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
