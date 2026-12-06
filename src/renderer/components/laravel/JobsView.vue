<script lang="ts" setup>
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import JobsTab from '../../../lens/tabs/JobsTab.vue';
import { useKeptRecords } from '@/composables/useKeptRecords';
import { usePayloadStore } from '@ui/stores/payload';
import { computed } from 'vue';

const payloadStore = usePayloadStore();
const records = useKeptRecords('jobs');
const jobs = computed(() => records.value.jobs.value);
</script>

<template>
    <div class="h-full min-h-0 flex flex-col">
        <ViewToolbar
            :count="jobs.length"
            noun="job"
            :can-clear="payloadStore.get('jobs').length > 0"
            @clear="payloadStore.clear('jobs')"
        />
        <JobsTab
            class="flex-1 min-h-0"
            :jobs="jobs"
            :requests="[]"
            :selected-id="null"
            :counts="{}"
        />
    </div>
</template>
