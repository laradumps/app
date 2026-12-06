import { computed } from 'vue';
import { useScreenStore } from '@/store/screen';
import { usePayloadStore } from '@ui/stores/payload';
import { useLogStore } from '@/store/logs.js';
import { useTailLogStore } from '@/store/tail-log';
import { useProfileStore } from '@/store/profile';
import { useSettingsStore } from '@ui/stores/settings';

export function useScreenLists() {
    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();
    const payloadStore = usePayloadStore();
    const logStore = useLogStore();
    const tailLogStore = useTailLogStore();
    const profileStore = useProfileStore();

    const screenLists = computed(() => {
        const stores: Record<string, any> = {
            logs: settingsStore.settings.tail_log_enabled
                ? { ...tailLogStore.entries, ...tailLogStore.incoming }
                : { ...logStore.logs, ...logStore.incoming },
            profiler: profileStore.profiles
        };

        const result: Record<string, any[]> = {};

        for (const screen of screenStore.allVisible()) {
            const items = stores[screen.screen_name] || payloadStore.get(screen.screen_name);
            result[screen.screen_name] = Array.isArray(items)
                ? items
                : items && typeof items === 'object'
                  ? Object.values(items)
                  : [];
        }

        return result;
    });

    return { screenLists };
}
