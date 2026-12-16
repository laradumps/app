import { onUnmounted, ref } from 'vue';
import {
    readThemeMode,
    resolveColorScheme,
    resolvePalette,
    THEME_KEY,
    type ThemeMode
} from '../settings.ts';

export function computeThemeState(mode: ThemeMode, osDarkMatches: boolean) {
    const palette = resolvePalette(mode, osDarkMatches);
    return {
        palette,
        scheme: resolveColorScheme(palette)
    };
}

export function nextToggledThemeMode(currentScheme: 'dark' | 'light'): ThemeMode {
    return currentScheme === 'dark' ? 'light' : 'dark';
}

export function persistThemeMode(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, mode: ThemeMode): void {
    if (!storage) return;
    try {
        if (mode === 'system') storage.removeItem(THEME_KEY);
        else storage.setItem(THEME_KEY, mode);
    } catch {}
}

export function useLensTheme() {
    const lensHost = document.querySelector('laradumps-lens');
    const osDark = window.matchMedia('(prefers-color-scheme: dark)');
    const themeMode = ref(readThemeMode());
    const initial = computeThemeState(themeMode.value, osDark.matches);
    const resolvedPalette = ref(initial.palette);
    const theme = ref(initial.scheme);

    lensHost?.setAttribute('data-theme', theme.value);
    lensHost?.setAttribute('data-palette', resolvedPalette.value);

    const setThemeMode = (mode: ThemeMode) => {
        themeMode.value = mode;
        const next = computeThemeState(mode, osDark.matches);
        resolvedPalette.value = next.palette;
        theme.value = next.scheme;
        lensHost?.setAttribute('data-theme', theme.value);
        lensHost?.setAttribute('data-palette', next.palette);
        persistThemeMode(typeof localStorage !== 'undefined' ? localStorage : undefined, mode);
    };

    const toggleTheme = () => setThemeMode(nextToggledThemeMode(theme.value));
    const onOsTheme = () => themeMode.value === 'system' && setThemeMode('system');
    osDark.addEventListener('change', onOsTheme);

    onUnmounted(() => {
        osDark.removeEventListener('change', onOsTheme);
    });

    return {
        themeMode,
        resolvedPalette,
        theme,
        setThemeMode,
        toggleTheme
    };
}
