<script lang="ts" setup>
import ListTail from '@/components/app/ListTail.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import HttpTab from '../../../lens/tabs/HttpTab.vue';
import RequestPicker from '../../../lens/RequestPicker.vue';
import { httpRequestsOf } from '../../../lens/http-calls';
import { usePayloadStore } from '@ui/stores/payload';
import type { Payload } from '@ui/types/Payload';
import { computed, ref, watch } from 'vue';

const payloadStore = usePayloadStore();
const items = computed(() => payloadStore.get('http') as Payload[]);
const grouped = computed(() => httpRequestsOf(items.value));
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

const shown = computed(() => (selectedId.value ? (grouped.value.byRequest.get(selectedId.value) ?? []) : items.value));
const emptySet = new Set<string>();
const newCount = computed(() => {
    if (following.value) return 0;
    const index = grouped.value.requests.findIndex((r) => r.id === selectedId.value);
    return index < 0 ? 0 : grouped.value.requests.length - 1 - index;
});
</script>

<template>
    <div class="h-full min-h-0 flex flex-col">
        <ViewToolbar
            :count="grouped.calls.length"
            noun="call"
            :can-clear="items.length > 0"
            @clear="payloadStore.clear('http')"
        />
        <EmptyHero
            v-if="items.length === 0"
            class="flex-1"
            screen="http"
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
                    :n-plus-one="emptySet"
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
                <HttpTab
                    :key="selectedId ?? 'all'"
                    :items="shown"
                >
                    <template
                        v-if="shown.length"
                        #tail
                    >
                        <ListTail screen="http" />
                    </template>
                </HttpTab>
            </div>
        </template>
    </div>
</template>
