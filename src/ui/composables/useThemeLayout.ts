import { computed } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { themeLayout, themeName } from '../../shared/theme';
import { appPlatform } from '../../shared/platform';

export function useThemeLayout() {
    const settingsStore = useSettingsStore();
    const selectedTheme = computed(() =>
        settingsStore.settings.installed_themes?.find(
            (theme) => themeName(theme.id) === settingsStore.settings.theme && !theme.premium
        )
    );
    const layout = computed(() => {
        if (settingsStore.settings.use_theme_layout === false) return {};
        const { chrome, ...rest } = themeLayout(selectedTheme.value);
        if (appPlatform === 'darwin' || appPlatform === 'win32') return rest.cli ? { cli: rest.cli } : {};
        return rest;
    });
    const isTerminal = computed(() => selectedTheme.value?.name === 'Terminal' || layout.value.cli === true);

    return { selectedTheme, layout, isTerminal };
}
