<script lang="ts" setup>
import ListTail from '@/components/app/ListTail.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import HttpTab from '../../../lens/tabs/HttpTab.vue';
import RequestBrowser from './RequestBrowser.vue';
import { httpRequestsOf } from '../../../lens/http-calls';
import { usePayloadStore } from '@ui/stores/payload';
import type { Payload } from '@ui/types/Payload';
import { computed } from 'vue';
import { useProjectShelfStore } from '@/store/project-shelf';
import { useRequestSelection } from '@/composables/useRequestSelection';

const payloadStore = usePayloadStore();
const shelfStore = useProjectShelfStore();
const items = computed(() => payloadStore.get('http') as Payload[]);
const grouped = computed(() => httpRequestsOf(items.value));
const { selectedId, newCount, select, selectLatest, markSeen } = useRequestSelection(
    grouped,
    () => `http ${shelfStore.shown}`
);

const shown = computed(() => (selectedId.value ? (grouped.value.byRequest.get(selectedId.value) ?? []) : items.value));
const emptySet = new Set<string>();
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
        <RequestBrowser
            v-else
            :requests="grouped.requests"
            :selected-id="selectedId"
            :counts="grouped.counts"
            :n-plus-one="emptySet"
            :new-count="newCount"
            @select="select"
            @latest="selectLatest"
            @seen="markSeen"
        >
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
        </RequestBrowser>
    </div>
</template>
