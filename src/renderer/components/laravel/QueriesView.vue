<script lang="ts" setup>
import ListTail from '@/components/app/ListTail.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import QueriesTab from '../../../lens/tabs/QueriesTab.vue';
import RequestPicker from '../../../lens/RequestPicker.vue';
import { queryStatsOf } from '../../../lens/query-stats';
import { requestsOf } from '@/utils/queryRequests';
import { usePayloadStore } from '@ui/stores/payload';
import type { Payload } from '@ui/types/Payload';
import { computed, ref, watch } from 'vue';

const payloadStore = usePayloadStore();
const items = computed(() => payloadStore.get('queries') as Payload[]);
const grouped = computed(() => requestsOf(items.value));
const latestId = computed(() => grouped.value.requests.at(-1)?.id ?? null);

const selectedId = ref<string | null>(null);
const following = ref(true);

watch(
    [latestId, () => grouped.value.byRequest],
    ([latest, byRequest]) => {
        if (following.value || !selectedId.value || !byRequest.has(selectedId.value)) {
            selectedId.value = latest;
            following.value = true;
        }
    },
    { immediate: true }
);

const select = (id: string | null) => {
    selectedId.value = id;
    following.value = id === latestId.value;
};

const queryCount = computed(() => items.value.filter((item) => !item.queries?.transaction).length);
const shown = computed(() => (selectedId.value ? (grouped.value.byRequest.get(selectedId.value) ?? []) : items.value));
const nPlusOne = computed(
    () => new Set([...grouped.value.byRequest].filter(([, list]) => queryStatsOf(list).nPlusOne > 0).map(([id]) => id))
);
const newCount = computed(() => {
    if (following.value) return 0;
    const index = grouped.value.requests.findIndex((r) => r.id === selectedId.value);
    return index < 0 ? 0 : grouped.value.requests.length - 1 - index;
});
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
        <template v-else>
            <div
                v-if="grouped.requests.length"
                class="shrink-0 flex items-center h-10 px-2 border-b border-line text-xs"
            >
                <RequestPicker
                    :requests="grouped.requests"
                    :selected-id="selectedId"
                    :counts="grouped.counts"
                    :n-plus-one="nPlusOne"
                    max-height="60vh"
                    :docked="false"
                    :panel-open="false"
                    :upward="false"
                    :new-count="newCount"
                    @select="select"
                    @latest="select(latestId)"
                />
            </div>
            <div class="flex-1 min-h-0">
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
            </div>
        </template>
    </div>
</template>
