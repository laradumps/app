<script lang="ts" setup>
import ListTail from '@/components/app/ListTail.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import BrainView from '../../../lens/components/BrainView.vue';
import { useKeptRecords } from '@/composables/useKeptRecords';
import { usePayloadStore } from '@ui/stores/payload';
import { computed } from 'vue';

const payloadStore = usePayloadStore();
const records = useKeptRecords('brain');
const brains = computed(() => records.value.brainStore.brains);
const workflowCount = computed(() => Object.keys(brains.value).length);
</script>

<template>
    <div class="h-full min-h-0 flex flex-col overflow-hidden">
        <ViewToolbar
            :count="workflowCount"
            noun="workflow"
            :can-clear="payloadStore.get('brain').length > 0"
            @clear="payloadStore.clear('brain')"
        />
        <EmptyHero
            v-if="workflowCount === 0"
            class="flex-1"
            screen="brain"
        />
        <BrainView
            v-else
            class="flex-1 min-h-0"
            :items="brains"
        >
            <template #tail>
                <ListTail screen="brain" />
            </template>
        </BrainView>
    </div>
</template>
