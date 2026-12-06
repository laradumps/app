import { openSettings } from '@/composables/usePages';
import { DARK_THEMES, LIGHT_THEMES, useSettingsStore } from '@ui/stores/settings';
import { themeName } from '../../shared/theme';

const PREFIX = 'theme:';
const MORE = `${PREFIX}__more`;

export function useThemeMenu() {
    const settingsStore = useSettingsStore();

    const themeSubmenu = () => {
        const current = settingsStore.settings.theme;
        const themes = settingsStore.themes as Record<string, string>;
        const themeItem = (key: string) => ({ id: PREFIX + key, label: themes[key], checked: current === key });
        const group = (label: string, keys: string[]) => [
            { separator: true },
            { label, enabled: false },
            ...keys.filter((key) => key in themes).map(themeItem)
        ];
        const installed = [...(settingsStore.settings.installed_themes ?? [])]
            .sort((a, b) => Number(Boolean(b.premium)) - Number(Boolean(a.premium)))
            .map((theme) => ({
                id: PREFIX + themeName(theme.id),
                label: theme.premium ? `${theme.name} (Pro)` : theme.name,
                checked: current === themeName(theme.id),
                enabled: !theme.premium
            }));
        return [
            ...installed,
            ...(installed.length ? [{ separator: true }] : []),
            themeItem('system'),
            ...group('Light', LIGHT_THEMES),
            ...group('Dark', DARK_THEMES),
            { separator: true },
            { id: MORE, label: 'More Themes…' }
        ];
    };

    const pickTheme = async (id: string): Promise<boolean> => {
        if (!id.startsWith(PREFIX)) return false;
        if (id === MORE) {
            openSettings('themes');
            return true;
        }
        const value = id.slice(PREFIX.length);
        settingsStore.settings.theme = value;
        await settingsStore.update();
        if (value === 'system') window.ipcRenderer.send('native-theme');
        return true;
    };

    const openThemePopup = async (event: MouseEvent) => {
        if (!window.ipcRenderer) {
            openSettings('themes');
            return;
        }
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
            x: Math.round(rect.left),
            y: Math.round(rect.top - 4),
            items: themeSubmenu()
        });
        if (picked) await pickTheme(picked);
    };

    return { themeSubmenu, pickTheme, openThemePopup };
}
