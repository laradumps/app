import { computed, watch } from 'vue';
import { usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';

export function useUnreadBadge() {
    const payloadStore = usePayloadStore();
    const settingsStore = useSettingsStore();

    const unread = computed(() =>
        settingsStore.settings.show_badge_count
            ? payloadStore.get('home').filter((dump) => dump.show_badge_count && dump.type !== 'screen').length
            : 0
    );

    watch(unread, (count) => window.ipcRenderer.send('badge-icon.set', count), { immediate: true });
}
