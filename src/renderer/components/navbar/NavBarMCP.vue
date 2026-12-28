<script setup lang="ts">
import { computed } from 'vue';
import { CpuChipIcon } from '@heroicons/vue/24/outline';
import { openSettings } from '@/composables/usePages';
import { useMcpStatus } from '@/composables/useMcpStatus';

const { enabled, failed, port } = useMcpStatus();
const title = computed(() =>
    failed.value ? `MCP Server could not start on port ${port.value}` : `MCP Server on port ${port.value}`
);
</script>

<template>
    <button
        v-if="enabled"
        type="button"
        class="flex w-full items-center justify-between gap-2 px-2 py-1.5 rounded-md transition-colors cursor-pointer outline-none text-base-content/70 hover:bg-base-content/5 hover:text-base-content focus-visible:ring-2 focus-visible:ring-primary/60"
        :title="title"
        @click="openSettings('mcp')"
    >
        <span class="flex items-center gap-2">
            <CpuChipIcon class="size-3.5" />
            <span class="font-medium text-xs">MCP Server</span>
        </span>
        <span
            class="mr-1 size-2 rounded-full"
            :class="failed ? 'bg-error' : 'bg-success'"
        ></span>
    </button>
</template>
