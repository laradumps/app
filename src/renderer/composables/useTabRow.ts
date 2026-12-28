import { computed } from 'vue';
import { appPlatform } from '../../shared/platform';
import { useSettingsStore } from '@ui/stores/settings';
import { useThemeLayout } from '@ui/composables/useThemeLayout';

export function useTabRow() {
    const settingsStore = useSettingsStore();
    const { isTerminal } = useThemeLayout();

    return computed(() => {
        if (isTerminal.value) return false;
        if (appPlatform === 'win32') return !settingsStore.settings.theme?.startsWith('ld-');
        return appPlatform === 'darwin';
    });
}
