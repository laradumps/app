<script lang="ts" setup>
import BrainView from '@/components/laravel/BrainView.vue';
import HttpView from '@/components/laravel/HttpView.vue';
import JobsView from '@/components/laravel/JobsView.vue';
import LogView from '@/components/laravel/LogView.vue';
import MailView from '@/components/laravel/MailView.vue';
import ProfileView from '@/components/laravel/ProfileView.vue';
import QueriesView from '@/components/laravel/QueriesView.vue';
import DumpList from '@/components/dumps/DumpList.vue';
import EmptyState from '@ui/components/EmptyState.vue';
import { Payload } from '@ui/types/Payload';
import { usePayloadStore } from '@ui/stores/payload';
import { isKnownScreen } from '@ui/screens';
import { computed, provide, toRef } from 'vue';

const props = withDefaults(
    defineProps<{
        screenName: string;
        mode?: 'normal' | 'screen-window' | 'split-pane';
        yamlConfig?: Record<string, any>;
        hideHeader?: boolean;
        extraClass?: string;
        openScreenWindow?: (screen?: string) => void;
        dumpsBagFiltered?: Payload[];
        groupedDumps?: Record<string, Payload[]>;
        emptyScreenExclude?: string[];
        screenWindowItems?: any[];
        showWelcome?: boolean;
    }>(),
    {
        showWelcome: true
    }
);

const payloadStore = usePayloadStore();

const isScreenWindow = computed(() => props.mode === 'screen-window');

const VIEW_MAP: Record<string, any> = {
    profiler: ProfileView,
    logs: LogView,
    jobs: JobsView,
    mail: MailView,
    queries: QueriesView,
    brain: BrainView,
    http: HttpView
};

// ViewToolbar reads this to answer the clear-screen shortcut only for its own tab.
provide('screenName', toRef(props, 'screenName'));

const activeView = computed(() => VIEW_MAP[props.screenName] ?? null);

// Each known view takes a different slice of props; build only what it declares
// so nothing leaks onto the root element as a stray attribute.
const viewProps = computed<Record<string, any>>(() => {
    const fillClass = isKnownScreen(props.screenName) ? 'h-full min-h-0 flex-1' : '';
    const base = {
        class: [props.extraClass, fillClass].filter(Boolean).join(' '),
        hideHeader: props.hideHeader
    };

    switch (props.screenName) {
        case 'logs':
            return {
                ...base,
                yamlConfig: props.yamlConfig,
                inScreenWindow: isScreenWindow.value,
                items: props.screenWindowItems
            };
        case 'profiler':
            return { ...base, yamlConfig: props.yamlConfig };
        case 'mail':
            return { ...base, inScreenWindow: isScreenWindow.value };
        default:
            return base;
    }
});

const isGenericDumpScreen = computed(
    () => !isKnownScreen(props.screenName) && Boolean(props.dumpsBagFiltered && props.groupedDumps)
);
</script>

<template>
    <component
        :is="activeView"
        v-if="activeView"
        v-bind="viewProps"
        @open-screen-window="openScreenWindow"
    />

    <KeepAlive>
        <DumpList
            v-if="isGenericDumpScreen"
            :key="screenName"
            :screen-name="screenName"
            :dumps-bag-filtered="dumpsBagFiltered"
            :grouped-dumps="groupedDumps"
            :empty-screen-exclude="emptyScreenExclude"
            :show-welcome="showWelcome"
        />
    </KeepAlive>

    <div
        v-if="!activeView && !isGenericDumpScreen"
        class="px-3"
    >
        <div
            v-if="payloadStore.get(screenName).length === 0"
            class="flex items-center justify-center h-full py-20"
        >
            <EmptyState :screen="screenName" />
        </div>
    </div>
</template>
