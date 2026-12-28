<script lang="ts" setup>
import ListTail from '@/components/app/ListTail.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import QueriesTab from '../../../lens/tabs/QueriesTab.vue';
import RequestBrowser from './RequestBrowser.vue';
import { queryStatsOf } from '../../../lens/query-stats';
import { requestsOf } from '@/utils/queryRequests';
import { usePayloadStore } from '@ui/stores/payload';
import type { Payload } from '@ui/types/Payload';
import { computed } from 'vue';
import { useProjectShelfStore } from '@/store/project-shelf';
import { useRequestSelection } from '@/composables/useRequestSelection';

const payloadStore = usePayloadStore();
const shelfStore = useProjectShelfStore();
const items = computed(() => payloadStore.get('queries') as Payload[]);
const grouped = computed(() => requestsOf(items.value));
const { selectedId, newCount, select, selectLatest, markSeen } = useRequestSelection(
    grouped,
    () => `queries ${shelfStore.shown}`
);

const queryCount = computed(() => items.value.filter((item) => !item.queries?.transaction).length);
const shown = computed(() => (selectedId.value ? (grouped.value.byRequest.get(selectedId.value) ?? []) : items.value));
const nPlusOne = computed(
    () => new Set([...grouped.value.byRequest].filter(([, list]) => queryStatsOf(list).nPlusOne > 0).map(([id]) => id))
);
</script>

<template>
    <div class="h-full min-h-0 flex flex-col">
        <ViewToolbar
            :count="queryCount"
            noun="query"
            :can-clear="items.length > 0"
            @clear="payloadStore.clear('queries')"
        />
        <EmptyHero
            v-if="items.length === 0"
            class="flex-1"
            screen="queries"
        />
        <RequestBrowser
            v-else
            :requests="grouped.requests"
            :selected-id="selectedId"
            :counts="grouped.counts"
            :n-plus-one="nPlusOne"
            :new-count="newCount"
            @select="select"
            @latest="selectLatest"
            @seen="markSeen"
        >
            <QueriesTab
                :key="selectedId ?? 'all'"
                :items="shown"
            >
                <template
                    v-if="shown.length"
                    #tail
                >
                    <ListTail screen="queries" />
                </template>
            </QueriesTab>
        </RequestBrowser>
    </div>
</template>
