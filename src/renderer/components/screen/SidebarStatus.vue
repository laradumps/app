<script setup lang="ts">
import { computed } from 'vue';
import { Cog6ToothIcon } from '@heroicons/vue/24/outline';
import { openSettings } from '@/composables/usePages';
import { useXDebug } from '@/store/xdebug';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSettingsStore } from '@ui/stores/settings';

const props = defineProps<{ lensOn: boolean }>();
const emit = defineEmits<{ toggleLens: [] }>();

const settingsStore = useSettingsStore();
const currentProjectStore = useCurrentProject();
const xDebugStore = useXDebug();

const rows = computed(() => {
    const { mcp_enabled, mcp_port } = settingsStore.settings;
    return [
        {
            label: 'Xdebug',
            value: xDebugStore.active ? 'on' : '',
            run: () => window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: 'xdebug' }))
        },
        { label: 'MCP Server', value: mcp_enabled ? `:${mcp_port || 3002}` : '', run: () => openSettings() },
        ...(currentProjectStore.projectInfo?.path
            ? [{ label: 'Lens', value: props.lensOn ? 'on' : '', run: () => emit('toggleLens') }]
            : [])
    ];
});
</script>

<template>
    <div class="mt-3 pt-3 border-t border-base-content/8 space-y-0.5 text-[0.78rem] select-none">
        <div
            class="ld-sidebar-heading px-2 pb-1 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45"
        >
            Environments
        </div>
        <button
            v-for="row in rows"
            :key="row.label"
            type="button"
            class="w-full h-7 px-2 rounded-md flex items-center justify-between text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
            @click="row.run()"
        >
            <span>{{ row.label }}</span>
            <span
                class="ld-sidebar-value font-mono text-ld-2xs"
                :class="row.value ? 'text-success font-medium' : 'text-base-content/45'"
                >{{ row.value || 'off' }}</span
            >
        </button>
    </div>

    <div
        class="mt-auto pt-2 border-t border-base-content/10 flex items-center justify-end gap-1 text-[0.78rem] select-none"
    >
        <button
            type="button"
            class="grid place-items-center size-7 rounded-md text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
            title="Settings"
            aria-label="Settings"
            @click="openSettings()"
        >
            <Cog6ToothIcon class="size-4" />
        </button>
    </div>
</template>
