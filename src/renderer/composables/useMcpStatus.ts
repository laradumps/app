import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { useSettingsStore } from '@ui/stores/settings';

type McpStatus = 'connected' | 'error' | 'loading' | 'disabled';

export function useMcpStatus() {
    const settingsStore = useSettingsStore();
    const status = ref<McpStatus>('loading');
    const enabled = computed(() => Boolean(settingsStore.settings.mcp_enabled));
    const port = computed(() => settingsStore.settings.mcp_port || 3002);
    const failed = computed(() => enabled.value && ['error', 'disabled'].includes(status.value));

    const onStatus = (_event: IpcRendererEvent, next: McpStatus) => {
        status.value = next;
    };

    onMounted(() => {
        window.ipcRenderer?.on('mcp:status', onStatus);
        window.ipcRenderer?.send('mcp:check-status');
    });
    onUnmounted(() => window.ipcRenderer?.off('mcp:status', onStatus));

    return { enabled, failed, port };
}
