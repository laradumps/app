<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import dayjs from 'dayjs';
import EmptyState from '@ui/components/EmptyState.vue';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useBrainStore, BrainWorkflow, BrainAction } from '../stores/brains';
import VueJsonPretty from 'vue-json-pretty';
import DumpLink from '@ui/dumps/DumpLink.vue';
import { useRowExpand } from '@ui/composables/useRowExpand';

const brainStore = useBrainStore();
const globalSearchStore = useGlobalSearchStore();

const forceRerenderCounter = ref(0);
const { openId, isOpen, toggle, close, onRowKeydown } = useRowExpand();

const statusFilter = ref<string | null>(null);
const sortBy = ref<'newest' | 'slowest' | 'name'>('newest');
const selectedActionId = ref<string | null>(null);
const inspectorTab = ref<'payload' | 'meta'>('payload');

const localWorkflowItems = ref<Record<string, BrainWorkflow>>({});

const props = defineProps<{
    items?: Record<string, BrainWorkflow>;
    inScreenWindow?: boolean;
}>();

defineEmits(['open-screen-window']);

const itemsProp = toRef(props, 'items');

watch(
    itemsProp,
    (val) => {
        localWorkflowItems.value = val ? { ...val } : {};
    },
    { immediate: true, deep: true }
);

watch(
    () => brainStore.brains,
    () => {
        forceRerenderCounter.value++;
    },
    { deep: true }
);

const effectiveItems = computed<Record<string, BrainWorkflow>>(() => {
    const hasLocal = Object.keys(localWorkflowItems.value).length > 0;
    return hasLocal ? localWorkflowItems.value : brainStore.brains;
});

const workflowMs = (workflowEntry: BrainWorkflow) => {
    const actions = workflowEntry.workflow.actions;
    if (!actions.length) return -1;

    const first = Math.min(...actions.map((action) => action.firstSeen ?? action.timestamp));
    const last = Math.max(...actions.map((action) => action.lastSeen ?? action.timestamp));

    return !first || !last || last < first ? -1 : last - first;
};

const filteredAndSortedProcesses = computed(() => {
    forceRerenderCounter.value;

    const query = globalSearchStore.search.toLowerCase();

    const list = Object.values(effectiveItems.value).filter(
        (workflowEntry) =>
            (!statusFilter.value || workflowEntry.workflow.status === statusFilter.value) &&
            (workflowEntry.className.toLowerCase().includes(query) ||
                workflowEntry.run_workflow_id.toLowerCase().includes(query))
    );

    if (sortBy.value === 'name') return list.sort((a, b) => a.className.localeCompare(b.className));
    if (sortBy.value === 'slowest') return list.sort((a, b) => workflowMs(b) - workflowMs(a));

    return list.sort((a, b) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime());
});

const openWorkflow = computed(() =>
    openId.value
        ? Object.values(effectiveItems.value).find((p) => p.run_workflow_id === openId.value || p.id === openId.value)
        : undefined
);

const openActions = computed<BrainAction[]>(() => {
    const workflowEntry = openWorkflow.value;
    if (!workflowEntry) return [];

    return workflowEntry.workflow.actions
        .map((action) => ({ ...action, ide_handle: action.ide_handle ?? workflowEntry.ide_handle }))
        .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
});

const selectedAction = computed(
    () =>
        openActions.value.find((action) => action.id === selectedActionId.value) ??
        openActions.value.find((action) => action.status === 'error') ??
        openActions.value[openActions.value.length - 1]
);

watch(openId, () => {
    selectedActionId.value = null;
    inspectorTab.value = 'payload';
});

const selectAction = (action: BrainAction) => {
    selectedActionId.value = action.id;
    if (!action.meta) inspectorTab.value = 'payload';
    if (!action.payload) inspectorTab.value = 'meta';
};

const formatMs = (ms: number) => {
    if (ms < 0) return '-';
    if (ms < 1) return `${Math.round(ms * 1000)} µs`;
    if (ms < 1000) return `${trimZeroes(ms)} ms`;

    return `${trimZeroes(ms / 1000)} s`;
};

const formatDuration = (firstSeen?: number, lastSeen?: number) =>
    firstSeen == null || lastSeen == null || lastSeen < firstSeen ? '-' : formatMs(lastSeen - firstSeen);

const trimZeroes = (value: number): string => {
    const fixed = value.toFixed(2);
    if (fixed.endsWith('.00')) return fixed.replace('.00', '');
    return fixed.replace(/0+$/, '').replace(/\.$/, '');
};

const actionTiming = (action: BrainAction) =>
    ['processed', 'processing', 'error'].includes(action.status)
        ? formatDuration(action.firstSeen, action.lastSeen)
        : action.status;

const shortName = (className: string) => className.substring(className.lastIndexOf('\\') + 1);

const STATUS_LABEL: Record<string, string> = {
    processed: 'Completed',
    processing: 'Running',
    pending: 'Pending',
    error: 'Error'
};

const STATUS_DOT: Record<string, string> = {
    processed: 'bg-success',
    processing: 'bg-warning',
    pending: 'bg-info',
    error: 'bg-error'
};

const dotClass = (status: string) => STATUS_DOT[status] ?? 'bg-base-content/30';

const rowClass = (workflowEntry: BrainWorkflow) => [
    workflowEntry.workflow.status === 'error'
        ? 'bg-error/[0.05] hover:bg-error/[0.085]'
        : workflowEntry.workflow.status === 'processing'
          ? 'bg-warning/[0.045] hover:bg-warning/[0.08]'
          : 'hover:bg-base-content/[0.025]',
    isOpen(workflowEntry.run_workflow_id)
        ? workflowEntry.workflow.status === 'error'
            ? 'shadow-[inset_2px_0_0_var(--color-error)]'
            : 'shadow-[inset_2px_0_0_var(--ld-accent,var(--color-primary))]'
        : ''
];

const tabClass = (active: boolean) => [
    'px-2 py-0.5 rounded-ld-sm border text-ld-xs font-medium cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none',
    active
        ? 'border-base-content/20 bg-base-content/10 text-base-content'
        : 'border-base-content/10 text-base-content/55 hover:text-base-content'
];
</script>

<template>
    <div class="flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
        <div class="@container flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col">
            <ol
                v-if="filteredAndSortedProcesses.length > 0"
                class="list-none m-0 p-0 text-ld-md"
                data-row-list
            >
                <li
                    v-for="workflowEntry in filteredAndSortedProcesses"
                    :key="workflowEntry.run_workflow_id"
                    class="border-b border-base-content/[0.08] transition-colors"
                    :class="rowClass(workflowEntry)"
                >
                    <div
                        :data-row-id="workflowEntry.run_workflow_id"
                        tabindex="0"
                        :aria-expanded="isOpen(workflowEntry.run_workflow_id)"
                        class="ld-brain-row grid items-center gap-2.5 px-3.5 py-2.5 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                        @click="toggle(workflowEntry.run_workflow_id)"
                        @keydown="onRowKeydown($event, workflowEntry.run_workflow_id)"
                    >
                        <span
                            role="img"
                            :aria-label="STATUS_LABEL[workflowEntry.workflow.status] ?? workflowEntry.workflow.status"
                            :title="STATUS_LABEL[workflowEntry.workflow.status] ?? workflowEntry.workflow.status"
                            class="size-2 rounded-full"
                            :class="[
                                dotClass(workflowEntry.workflow.status),
                                { 'animate-pulse': workflowEntry.workflow.status === 'processing' }
                            ]"
                        ></span>

                        <div class="min-w-0 flex flex-col gap-0.5">
                            <span
                                class="truncate font-mono font-semibold text-base-content/95"
                                :title="workflowEntry.className"
                                >{{ shortName(workflowEntry.className) }}</span
                            >
                            <div class="flex items-center gap-1.5 min-w-0 font-mono text-ld-xs text-base-content/40">
                                <span class="shrink-0"
                                    >{{ workflowEntry.workflow.actions.length }}
                                    {{ workflowEntry.workflow.actions.length === 1 ? 'task' : 'tasks' }}</span
                                >
                                <template
                                    v-if="workflowEntry.ide_handle && workflowEntry.ide_handle.class_name !== 'empty'"
                                >
                                    <span aria-hidden="true">·</span>
                                    <DumpLink
                                        :ide-handler="workflowEntry.ide_handle"
                                        truncate
                                        middle-truncate
                                        :max-length="36"
                                        class="text-info/85 hover:text-info hover:underline"
                                    />
                                </template>
                                <span aria-hidden="true">·</span>
                                <span
                                    class="truncate"
                                    :title="workflowEntry.run_workflow_id"
                                    >{{ workflowEntry.run_workflow_id }}</span
                                >
                            </div>
                        </div>

                        <div class="flex items-center gap-3 font-mono text-ld-xs tabular-nums whitespace-nowrap">
                            <span
                                class="font-medium"
                                :class="
                                    workflowEntry.workflow.status === 'error' ? 'text-error' : 'text-base-content/60'
                                "
                                >{{ formatMs(workflowMs(workflowEntry)) }}</span
                            >
                            <span class="text-base-content/40">{{
                                dayjs(workflowEntry.updatedAt ?? workflowEntry.startedAt).format('HH:mm:ss')
                            }}</span>
                        </div>
                    </div>

                    <div
                        v-if="isOpen(workflowEntry.run_workflow_id) && openActions.length"
                        class="px-3.5 pt-0.5 pb-3.5 grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-2.5"
                    >
                        <div class="min-w-0 px-2 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80">
                            <div class="flex items-center justify-between gap-2 px-1 mb-1.5">
                                <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                    >Pipeline · {{ openActions.length }}
                                    {{ openActions.length === 1 ? 'task' : 'tasks' }}</span
                                >
                                <span class="text-ld-2xs text-base-content/35 truncate">Click a task to inspect</span>
                            </div>

                            <ol class="list-none m-0 p-0">
                                <li
                                    v-for="action in openActions"
                                    :key="action.id"
                                    class="ld-pipe-step relative"
                                >
                                    <button
                                        type="button"
                                        class="flex items-center gap-2.5 w-full px-2 py-1.5 rounded-md text-left cursor-pointer transition-colors"
                                        :class="
                                            selectedAction?.id === action.id
                                                ? 'bg-base-content/10'
                                                : 'hover:bg-base-content/[0.05]'
                                        "
                                        :aria-pressed="selectedAction?.id === action.id"
                                        @click="selectAction(action)"
                                    >
                                        <span
                                            aria-hidden="true"
                                            class="ld-pipe-rail relative flex justify-center self-stretch w-3 shrink-0"
                                        >
                                            <span
                                                class="relative z-1 my-auto size-2 rounded-full ring-2 ring-base-200"
                                                :class="[
                                                    dotClass(action.status),
                                                    { 'animate-pulse': action.status === 'processing' }
                                                ]"
                                            ></span>
                                        </span>
                                        <span
                                            class="min-w-0 truncate font-mono text-xs font-medium"
                                            :class="
                                                ['cancelled', 'skipped', 'stale'].includes(action.status)
                                                    ? 'text-base-content/45'
                                                    : 'text-base-content/95'
                                            "
                                            :title="`${action.class} · ${action.status}`"
                                            >{{ shortName(action.class) }}</span
                                        >
                                        <span
                                            class="ml-auto shrink-0 font-mono text-ld-xs tabular-nums whitespace-nowrap"
                                            :class="action.status === 'error' ? 'text-error' : 'text-base-content/50'"
                                            >{{ actionTiming(action) }}</span
                                        >
                                    </button>
                                </li>
                            </ol>
                        </div>

                        <div
                            v-if="selectedAction"
                            class="min-w-0 max-h-96 overflow-auto px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80"
                        >
                            <div class="flex items-start justify-between gap-2 mb-2">
                                <div class="min-w-0">
                                    <div
                                        class="truncate font-mono text-xs font-semibold text-base-content"
                                        :title="selectedAction.class"
                                    >
                                        {{ shortName(selectedAction.class) }}
                                    </div>
                                    <div
                                        class="flex items-center gap-1.5 min-w-0 font-mono text-ld-xs text-base-content/45"
                                    >
                                        <span
                                            aria-hidden="true"
                                            class="size-1.5 rounded-full shrink-0"
                                            :class="dotClass(selectedAction.status)"
                                        ></span>
                                        <span class="shrink-0">{{ selectedAction.status }}</span>
                                        <span aria-hidden="true">·</span>
                                        <span class="shrink-0">{{
                                            formatDuration(selectedAction.firstSeen, selectedAction.lastSeen)
                                        }}</span>
                                        <template
                                            v-if="
                                                selectedAction.ide_handle &&
                                                selectedAction.ide_handle.class_name !== 'empty'
                                            "
                                        >
                                            <span aria-hidden="true">·</span>
                                            <DumpLink
                                                :ide-handler="selectedAction.ide_handle"
                                                truncate
                                                middle-truncate
                                                :max-length="32"
                                                class="text-info/85 hover:text-info hover:underline"
                                            />
                                        </template>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1 shrink-0">
                                    <button
                                        type="button"
                                        :disabled="!selectedAction.payload"
                                        :class="tabClass(inspectorTab === 'payload')"
                                        @click="inspectorTab = 'payload'"
                                    >
                                        Payload
                                    </button>
                                    <button
                                        type="button"
                                        :disabled="!selectedAction.meta"
                                        :class="tabClass(inspectorTab === 'meta')"
                                        @click="inspectorTab = 'meta'"
                                    >
                                        Meta
                                    </button>
                                </div>
                            </div>

                            <pre
                                v-if="inspectorTab === 'payload' && selectedAction.payload"
                                class="sf-dump-debug overflow-auto text-xs break-all whitespace-pre-line"
                                v-safe-html="selectedAction.payload[0]"
                            ></pre>
                            <VueJsonPretty
                                v-else-if="inspectorTab === 'meta' && selectedAction.meta"
                                :show-icon="true"
                                :show-length="true"
                                :show-line="false"
                                :data="selectedAction.meta"
                                :deep="2"
                            />
                            <p
                                v-else
                                class="py-3 text-center text-xs text-base-content/40"
                            >
                                Nothing to show
                            </p>
                        </div>
                    </div>
                </li>
            </ol>

            <div
                v-else
                class="flex items-center justify-center h-full min-h-[12rem] pointer-events-none"
            >
                <EmptyState />
            </div>
            <slot
                v-if="filteredAndSortedProcesses.length > 0"
                name="tail"
            />
        </div>
    </div>
</template>

<style scoped>
.ld-brain-row {
    grid-template-columns: 8px minmax(0, 1fr) auto;
}

.ld-pipe-rail::before {
    content: '';
    position: absolute;
    top: -6px;
    bottom: -6px;
    width: 1px;
    background: color-mix(in oklab, var(--color-base-content) 22%, transparent);
}

.ld-pipe-step:first-child .ld-pipe-rail::before {
    top: 50%;
}

.ld-pipe-step:last-child .ld-pipe-rail::before {
    bottom: 50%;
}

.ld-pipe-step:only-child .ld-pipe-rail::before {
    display: none;
}
</style>
