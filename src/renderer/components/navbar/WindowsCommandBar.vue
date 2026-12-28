<script setup lang="ts">
import ColorFilter from '@/components/navbar/ColorFilter.vue';
import { useMcpStatus } from '@/composables/useMcpStatus';
import { computed } from 'vue';
import { Cog6ToothIcon } from '@heroicons/vue/24/outline';
import { openSettings } from '@/composables/usePages';
import { useViewSummary } from '@/composables/useActiveView';
import { isViewer } from '../../../shared/platform';
import { usePausePayloadStore } from '@/store/pauses';
import { useSettingsStore } from '@ui/stores/settings';
import { useSSHStore } from '@/store/ssh';
import { useXDebug } from '@/store/xdebug';
import { useAlwaysOnTop } from '@/composables/useAlwaysOnTop';
import IconPin from '@/components/Icons/IconPin.vue';
import IconPlug from '@/components/Icons/IconPlug.vue';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';

const pauseStore = usePausePayloadStore();
const settingsStore = useSettingsStore();
const sshStore = useSSHStore();
const xDebugStore = useXDebug();
const { isAlwaysOnTop, toggleAlwaysOnTop } = useAlwaysOnTop('main');
const hasActiveConnection = computed(() => Boolean(sshStore.listenId || xDebugStore.active));
const { failed: mcpFailed } = useMcpStatus();
const { countLabel, canClear } = useViewSummary();
const clearShortcut = computed(() => settingsStore.settings.shortcuts?.clear_screen?.originalValue ?? 'Ctrl+L');

const clearScreen = () => window.dispatchEvent(new Event('ld-clear-screen'));
const openConnections = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(
        new CustomEvent('ld-open-connections', { detail: { x: rect.left, right: rect.right, y: rect.bottom + 4 } })
    );
};
const openCommands = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(
        new CustomEvent('ld-open-commands', { detail: { x: rect.left, right: rect.right, y: rect.bottom + 4 } })
    );
};
</script>

<template>
    <div
        data-ld-part="commandbar"
        class="ld-win-commandbar"
        role="toolbar"
    >
        <span class="ld-win-count">{{ pauseStore.is_paused ? `Paused · ${countLabel}` : countLabel }}</span>
        <ColorFilter />
        <div
            id="ld-win-search"
            class="ld-win-search"
        ></div>
        <span
            class="ld-win-separator"
            aria-hidden="true"
        ></span>
        <button
            type="button"
            data-ld-action="icon"
            :aria-pressed="pauseStore.is_paused"
            :aria-label="pauseStore.is_paused ? 'Resume dumps' : 'Pause dumps'"
            :title="pauseStore.is_paused ? 'Resume dumps (Ctrl+P)' : 'Pause dumps (Ctrl+P)'"
            @click="pauseStore.toggle()"
        >
            <ToolbarIcon
                :name="pauseStore.is_paused ? 'play' : 'pause'"
                class="size-4"
            />
        </button>
        <button
            v-if="!isViewer"
            type="button"
            data-ld-action="icon"
            :aria-label="$t('clear_screen')"
            :title="`${$t('clear_screen')} (${clearShortcut})`"
            :disabled="!canClear"
            @click="clearScreen"
        >
            <ToolbarIcon
                name="trash"
                class="size-4"
            />
        </button>
        <span
            class="ld-win-separator"
            aria-hidden="true"
        ></span>
        <button
            type="button"
            data-ld-action="icon"
            :aria-pressed="isAlwaysOnTop"
            :title="$t('always_on_top')"
            :aria-label="$t('always_on_top')"
            @click="toggleAlwaysOnTop()"
        >
            <IconPin
                class="size-4"
                :active="isAlwaysOnTop"
            />
        </button>
        <button
            type="button"
            data-ld-action="icon"
            :title="mcpFailed ? 'MCP Server could not start' : 'Connections (Xdebug, SSH, MCP, Lens)'"
            aria-label="Connections"
            aria-haspopup="menu"
            @click="openConnections"
        >
            <span class="relative inline-flex items-center">
                <IconPlug class="size-4" />
                <span
                    v-if="mcpFailed || hasActiveConnection"
                    class="absolute -top-0.5 -right-0.5 size-1.5 rounded-full"
                    :class="mcpFailed ? 'bg-error' : 'bg-success'"
                />
            </span>
        </button>
        <button
            type="button"
            title="More"
            aria-label="More"
            aria-haspopup="menu"
            data-ld-action="icon"
            @click="openCommands"
        >
            <ToolbarIcon
                name="dots"
                class="size-4"
            />
        </button>
        <button
            type="button"
            data-ld-action="icon"
            :title="`${$t('settings.settings')} (Ctrl+,)`"
            :aria-label="$t('settings.settings')"
            data-testid="toolbar-settings"
            @click="openSettings()"
        >
            <Cog6ToothIcon class="size-4" />
        </button>
    </div>
</template>
