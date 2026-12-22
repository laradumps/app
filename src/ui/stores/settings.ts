import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { Settings } from '../../shared/settings/types';
import { DEFAULT_SETTINGS } from '../../shared/settings/defaults';
import { deepClone } from '@ui/utils/deep_clone';
import { themeName } from '../../shared/theme';
import { appPlatform } from '../../shared/platform';
import {
    codeFontForUi,
    resolveCodeFontSize,
    resolveCodeFontStack,
    resolveFontOffsetPx,
    resolveUiFontId,
    resolveUiFontStack
} from '../../shared/settings/code-font';

export const LIGHT_THEMES = ['laradumps-light', 'light', 'nord', 'winter', 'corporate', 'retro'];
export const DARK_THEMES = [
    'laradumps',
    'dark',
    'dracula',
    'dim',
    'night',
    'synthwave',
    'tokyonight',
    'laravel13',
    'aurora'
];

const themeColors = {
    system: 'System',
    laradumps: 'LaraDumps',
    'laradumps-light': 'LaraDumps Light',
    light: 'Light',
    nord: 'Nord',
    winter: 'Winter',
    corporate: 'Corporate',
    retro: 'Retro',
    dark: 'Dark',
    dracula: 'Dracula',
    dim: 'Dim',
    night: 'Night',
    synthwave: 'Synthwave',
    tokyonight: 'Tokyo Night',
    laravel13: 'Laravel 13',
    aurora: 'Aurora',
    custom: 'Custom'
};

const languageOptions = {
    en: 'English',
    pt_BR: 'Português (BR)',
    es_ES: 'Español (ES)',
    fa_IR: 'فارسی (IR)',
    ar_AR: 'عربي (AR)',
    it_IT: 'Italiano (IT)',
    zh_CN: 'Chinese (CN)',
    id_ID: 'Indonesian (ID)',
    al_AL: 'Shqip (AL)',
    tr_TR: 'Türkçe (TR)',
    ko_KR: '한국어 (KR)'
};

const ideHandlerOptions = {
    'phpstorm://open?file={filepath}&line={line}': 'PHPStorm',
    'phpstorm://open?file={wsl_config}{filepath}&line={line}': 'PHPStorm WSL',
    'vscode://file/{filepath}:{line}': 'VS Code',
    'vscode://vscode-remote/{wsl_config}{filepath}:{line}': 'VS Code Remote',
    'vscode-insiders://file/{filepath}:{line}': 'VS Code Insiders',
    'cursor://file/{filepath}:{line}': 'Cursor',
    'zed://file/{filepath}:{line}': 'Zed',
    'subl://open?url=file://{filepath}&line={line}': 'Sublime',
    'atom://core/open/file?filename={filepath}&line={line}': 'Atom',
    'windsurf://file/{filepath}:{line}': 'WindSurf'
};

const checkForUpdateOptions = {
    auto_download: 'Automatic',
    manual_download: 'Manual Download',
    auto_install: 'Download and Install'
};

const autoLaunchOptions = {
    disabled: 'Disabled',
    enabled: 'Enabled'
};

const scrollDirection = {
    top: 'Top',
    bottom: 'Bottom'
};

const normalizeTheme = (theme: string): string => {
    if (theme === 'midnight') return 'light';
    if (theme === 'laravel12') return 'laravel13';
    return typeof theme === 'string' && (theme in themeColors || theme.startsWith('ld-')) ? theme : 'system';
};

export const useSettingsStore = defineStore('settings', () => {
    const themes = ref(themeColors);

    const savedSettings = localStorage.getItem('user-settings');
    const initial = savedSettings ? JSON.parse(savedSettings) : {};
    const settings = ref<Settings>({ ...DEFAULT_SETTINGS, ...initial });

    settings.value.theme = normalizeTheme(settings.value.theme);
    settings.value.ui_font = resolveUiFontId(settings.value.ui_font);
    settings.value.code_font = codeFontForUi(settings.value.ui_font);
    settings.value.code_font_size = resolveCodeFontSize(settings.value.code_font_size, appPlatform);

    document.documentElement.setAttribute('data-theme', settings.value.theme);

    const applyFonts = () => {
        const html = document.documentElement;
        const uiFont = resolveUiFontId(settings.value.ui_font);
        const codeFont = codeFontForUi(uiFont);
        const size = resolveCodeFontSize(settings.value.code_font_size, appPlatform);
        const offset = resolveFontOffsetPx(size, appPlatform);
        const sansStack = resolveUiFontStack(uiFont, appPlatform);
        const monoStack = resolveCodeFontStack(codeFont, appPlatform);
        html.setAttribute('data-ld-font', uiFont);
        html.style.setProperty('--font-sans', sansStack);
        html.style.setProperty('--font-mono', monoStack);
        html.style.setProperty('--ld-user-font-sans', sansStack);
        html.style.setProperty('--ld-user-font-mono', monoStack);
        html.style.setProperty('--ld-dump-code-size', `${size}px`);
        html.style.setProperty('--ld-font-offset', `${offset}px`);
    };

    applyFonts();

    const updateAvailable = ref<boolean>(false);
    const updateDownloaded = ref<boolean>(false);
    const updateDownloading = ref<boolean>(false);
    const updateProgress = ref<number>(0);
    const latestVersion = ref<string>('');

    const setUpdateAvailable = (version) => {
        latestVersion.value = String(version || '');
        updateAvailable.value = true;
        updateDownloading.value = false;
        updateProgress.value = 0;
    };

    const setUpdateDownloaded = (downloaded: boolean) => {
        updateDownloaded.value = downloaded;
        updateDownloading.value = false;
        updateProgress.value = 100;
        if (downloaded) {
            updateAvailable.value = true;
        }
    };

    const setUpdateDownloading = (downloading: boolean) => {
        updateDownloading.value = downloading;
    };

    const setUpdateProgress = (progress: number) => {
        updateProgress.value = progress;
    };

    const markUpdated = () => {
        updateAvailable.value = false;
        updateDownloaded.value = false;
        updateDownloading.value = false;
        updateProgress.value = 0;
    };

    const update = () => {
        const serializablePayload = deepClone(settings.value);

        localStorage.setItem('user-settings', JSON.stringify(serializablePayload));

        window.ipcRenderer.send('settings.store', serializablePayload);
    };

    const setSettings = (newSettings: any) => {
        newSettings.theme = normalizeTheme(newSettings.theme);
        newSettings.ui_font = resolveUiFontId(newSettings.ui_font);
        newSettings.code_font = codeFontForUi(newSettings.ui_font);
        newSettings.code_font_size = resolveCodeFontSize(newSettings.code_font_size, appPlatform);
        settings.value = newSettings;
        localStorage.setItem('user-settings', JSON.stringify(newSettings));
        applyFonts();
    };

    const setSplitPaneScreen = (screenName: string | null, orientation?: 'vertical' | 'horizontal') => {
        settings.value.split_pane_screen = screenName;
        if (orientation) {
            settings.value.split_pane_orientation = orientation;
        }
        update();
    };

    let splitSizeTimer: ReturnType<typeof setTimeout> | null = null;
    const setSplitPaneSize = (size: number) => {
        settings.value.split_pane_size = size;
        if (splitSizeTimer) clearTimeout(splitSizeTimer);
        splitSizeTimer = setTimeout(() => update(), 300);
    };

    const blurActive = ref(false);
    let glassObserver: MutationObserver | null = null;

    const applyGlassVars = () => {
        const html = document.documentElement;
        // Windows: Mica plus a light wallpaper washes out secondary text below 85%.
        // macOS: dumps and pages stay readable over the desktop; the material shows in bars and sidebars.
        const floor = appPlatform === 'win32' ? 85 : appPlatform === 'darwin' ? 80 : 0;
        html.style.setProperty('--glass-pct', `${Math.max(floor, settings.value.window_blur_opacity ?? 65)}%`);
    };

    const applyWindowBlur = (active?: boolean) => {
        if (typeof active === 'boolean') {
            blurActive.value = active;
        }

        const html = document.documentElement;
        // Store (Pro) themes paint opaque chrome: glass would make their sticky rows and panels see-through.
        const storeTheme = (settings.value.installed_themes ?? []).some(
            (theme) => themeName(theme.id) === settings.value.theme
        );

        // Reduce Transparency: solid surfaces (main also skips the vibrancy at launch).
        const reduced = window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches ?? false;

        if (blurActive.value && !storeTheme && !reduced) {
            html.classList.add('glass-enabled');
            applyGlassVars();

            // Guard: re-assert if anything removes the class (HMR, theme switches, etc.)
            if (!glassObserver) {
                glassObserver = new MutationObserver(() => {
                    if (!html.classList.contains('glass-enabled')) {
                        glassObserver!.disconnect();
                        html.classList.add('glass-enabled');
                        applyGlassVars();
                        glassObserver!.observe(html, { attributes: true, attributeFilter: ['class'] });
                    }
                });
                glassObserver.observe(html, { attributes: true, attributeFilter: ['class'] });
            }
        } else {
            if (glassObserver) {
                glassObserver.disconnect();
                glassObserver = null;
            }
            html.classList.remove('glass-enabled');
            html.style.removeProperty('--glass-pct');
        }
    };

    watch(
        () => settings.value.theme,
        (newTheme) => {
            localStorage.setItem('user-settings', JSON.stringify(settings.value));
            document.documentElement.setAttribute('data-theme', newTheme);
            applyWindowBlur();
        }
    );

    watch(
        () => settings.value.window_blur_opacity,
        () => applyWindowBlur()
    );

    watch(
        () => [settings.value.ui_font, settings.value.code_font_size],
        () => {
            settings.value.code_font = codeFontForUi(settings.value.ui_font);
            applyFonts();
        }
    );

    return {
        settings,
        update,
        themes,
        languageOptions,
        ideHandlerOptions,
        autoLaunchOptions,
        scrollDirection,
        checkForUpdateOptions,
        setSettings,
        updateAvailable,
        updateDownloaded,
        updateDownloading,
        updateProgress,
        latestVersion,
        setUpdateAvailable,
        setUpdateDownloaded,
        setUpdateDownloading,
        setUpdateProgress,
        markUpdated,
        setSplitPaneScreen,
        setSplitPaneSize,
        applyWindowBlur
    };
});
