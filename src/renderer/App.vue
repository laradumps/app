<script setup lang="ts">
import TheNavBar from '@/components/navbar/TheNavBar.vue';
import { useMacNative } from '@/composables/useMacNative';
import { useWindowsNative } from '@ui/composables/useWindowsNative';
import WindowsCommandBar from '@/components/navbar/WindowsCommandBar.vue';
import StatusLine from '@/components/navbar/StatusLine.vue';
import { usePayloadStore } from '@ui/stores/payload';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { useCurrentProject } from '@ui/stores/current-project';
import { useProjectRail } from '@/composables/useProjectRail';
import { projectTitle } from '@/composables/useProjectSwitching';
import ProjectRail from '@/components/navbar/ProjectRail.vue';
import { useMcpStore } from '@/store/mcp';
import { useOnboardingStore } from '@/store/onboarding';
import { useMcpBridge } from '@/composables/useMcpBridge';
import { useMemoryGuard } from '@/composables/useMemoryGuard';
import { appPlatform } from '../shared/platform';
import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';

import Toasters from '@ui/components/Toasters.vue';
import TheUpdateNotification from '@/components/app/TheUpdateNotification.vue';
import SettingsPage from '@/components/settings/SettingsPage.vue';
import XDebugSetupModal from '@/components/xdebug/XDebugSetupModal.vue';
import { customThemeCss, parseTheme, themeCss } from '../shared/theme';
import { closePages, openSettings, pageOpen, settingsPage } from '@/composables/usePages';
import NotificationWindow from '@/components/notification/NotificationWindow.vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useWindowsTitleBar } from '@/composables/useWindowsTitleBar';
import { beautifyShortcut, toElectronFormat } from '@/utils/shortcut';
import { setZoom, zoomFactor } from '@/composables/useZoom';
import ThemeMenuBar from '@/components/theme/ThemeMenuBar.vue';
import ThemeBuddyList from '@/components/theme/ThemeBuddyList.vue';
import ThemeWink from '@/components/theme/ThemeWink.vue';
import TerminalTitleBar from '@/components/theme/TerminalTitleBar.vue';
import TerminalPromptDock from '@/components/theme/TerminalPromptDock.vue';
import { sidebarCollapsed } from '@/composables/useSidebarState';
import { useXDebug } from '@/store/xdebug';

const payloadStore = usePayloadStore();
const settingsStore = useSettingsStore();
const xDebugStore = useXDebug();
const currentProjectStore = useCurrentProject();
const mcpStore = useMcpStore();
const onboarding = useOnboardingStore();
const { layout, isTerminal } = useThemeLayout();
const isVerticalSidebar = computed(
    () =>
        !isTerminal.value &&
        !onboarding.active &&
        !pageOpen() &&
        !(xDebugStore.active && xDebugStore.current?.project_path) &&
        !sidebarCollapsed.value &&
        (layout.value.tabs === 'side' ||
            (layout.value.tabs !== 'top' &&
                layout.value.tabs !== 'taskbar' &&
                settingsStore.settings.screen_layout === 'vertical'))
);

const { t } = useI18n();

useMemoryGuard();
useMcpBridge();
useWindowsTitleBar();

// Platform CSS (fonts, scrollbars, Windows contrast) hangs off these.
// Terminal theme overrides native chrome while active.
document.documentElement.dataset.platform = appPlatform;
const winNative = useWindowsNative();
watch([winNative, isTerminal], ([on, term]) => document.documentElement.toggleAttribute('data-fluent', on && !term), {
    immediate: true
});
const macNative = useMacNative();
watch(
    [macNative, isTerminal],
    ([on, term]) => document.documentElement.toggleAttribute('data-mac-native', on && !term),
    { immediate: true }
);
if (appPlatform === 'darwin' || appPlatform === 'win32') {
    // Inactive windows grey their selection (styles.css), like the system does.
    const setInactive = () => document.documentElement.toggleAttribute('data-inactive', !document.hasFocus());
    window.addEventListener('focus', setInactive);
    window.addEventListener('blur', setInactive);
}
if (appPlatform === 'darwin') {
    window.addEventListener('keydown', (event) => {
        if (event.metaKey && event.key === '[' && pageOpen()) closePages();
    });
}

const readyToLoad = ref(false);
const screen = ref<string | null>(new URLSearchParams(window.location.search).get('screen'));
if (screen.value === 'default') onboarding.init();

const windowProject = projectTitle(new URLSearchParams(window.location.search).get('project') ?? '');
const { hasRail } = useProjectRail();
const showRail = computed(() => screen.value === 'default' && hasRail.value && !pageOpen());
const isNotification = ref(new URLSearchParams(window.location.search).get('notification') === '1');

const getZoomLevel = (value: number): void => {
    setZoom(value, false);

    document.querySelector('body').addEventListener(
        'mousewheel',
        (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                setZoom(zoomFactor() + (e.deltaY > 0 ? -0.1 : 0.1));
            }
        },
        {
            passive: false
        }
    );
};

const ZOOM_ACTIONS: Record<string, () => number> = {
    'zoom-in': () => zoomFactor() + 0.1,
    'zoom-out': () => zoomFactor() - 0.1,
    'zoom-reset': () => 1
};
window.ipcRenderer.on('menu:action', (_event: unknown, name: string) => {
    if (ZOOM_ACTIONS[name]) setZoom(ZOOM_ACTIONS[name]());
});

/** System accent color (RRGGBBAA): Fluent and macOS skins, focus and selection on macOS; black or white text by its luminance. */
const applyAccent = (hex: unknown) => {
    if (typeof hex !== 'string' || !/^[0-9a-f]{8}$/i.test(hex)) return;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const html = document.documentElement;
    html.style.setProperty('--ld-accent', `#${hex.slice(0, 6)}`);
    html.style.setProperty('--ld-accent-content', 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? '#000' : '#fff');
};

onMounted(() => {
    window.ipcRenderer.on('init.reply', async (e: any, args) => {
        settingsStore.setSettings(args.settings);
        readyToLoad.value = true;
        settingsStore.applyWindowBlur(args.blurActive);
        applyAccent(args.accentColor);
        window.ipcRenderer.send('settings.init-shortcuts');

        await nextTick();
        settingsStore.applyWindowBlur();
    });

    window.ipcRenderer.on('app:accent-color', (_event, hex) => applyAccent(hex));
    window
        .matchMedia?.('(prefers-reduced-transparency: reduce)')
        .addEventListener('change', () => settingsStore.applyWindowBlur());
    window.ipcRenderer.on('menu:open-settings', () => openSettings());

    window.ipcRenderer.on('server.rejected', (_event, { ip }: { ip: string }) => {
        useToastStore().show(t('settings.server_token_rejected', { ip }), 'error', 10_000);
    });

    window.ipcRenderer.on('server.legacy-client', () => {
        useToastStore().show(t('settings.server_legacy_client'), 'warning', 15_000);
    });

    window.ipcRenderer.on('server.outdated-package', () => {
        useToastStore().show(t('settings.server_outdated_package'), 'warning', 15_000);
    });

    window.ipcRenderer.send('zoom-level');
    window.ipcRenderer.on('zoom-level.reply', (event, value) => getZoomLevel(value));

    window.ipcRenderer.on('mcp:log', (event, log: string) => {
        mcpStore.addLog(log);
    });

    window.ipcRenderer.invoke('mcp:get-logs-buffer').then((logs: string[]) => {
        logs.forEach((log) => {
            if (!mcpStore.logs.includes(log)) {
                mcpStore.addLog(log);
            }
        });
    });

    const applySystemTheme = (dark: boolean) => {
        if (settingsStore.settings.theme !== 'system') return;
        document.documentElement.setAttribute('data-theme', dark ? 'laradumps' : 'laradumps-light');
    };

    window.ipcRenderer.on('app:theme-dark', () => applySystemTheme(true));
    window.ipcRenderer.on('app:theme-light', () => applySystemTheme(false));

    if (settingsStore.settings.theme === 'system') window.ipcRenderer.send('native-theme');

    const urlParams = new URLSearchParams(window.location.search);

    if (urlParams.has('blur')) {
        settingsStore.applyWindowBlur(true);
    }

    const applyCustomCss = (css: string) => {
        let style = document.getElementById('ld-custom-theme') as HTMLStyleElement | null;
        if (!style) {
            style = document.createElement('style');
            style.id = 'ld-custom-theme';
            document.head.appendChild(style);
        }
        style.innerHTML = css ?? '';
    };

    watch(
        () => settingsStore.settings.custom_css,
        (css) => applyCustomCss(customThemeCss(css, false)),
        { immediate: true }
    );

    const applyInstalledThemes = (themes: unknown[] = []) => {
        let style = document.querySelector<HTMLStyleElement>('style[data-ld-theme]');
        if (!style) {
            style = document.createElement('style');
            style.dataset.ldTheme = '';
            document.head.appendChild(style);
        }
        style.textContent = themes
            .map((theme) => parseTheme(theme, (theme as { id?: unknown })?.id as string))
            .flatMap((parsed) => ('theme' in parsed && !parsed.theme.premium ? [themeCss(parsed.theme)] : []))
            .join('\n');
    };

    applyInstalledThemes(settingsStore.settings.installed_themes);

    watch(
        () => settingsStore.settings.installed_themes,
        (themes) => applyInstalledThemes(themes)
    );
});
</script>

<template>
    <div
        v-if="isNotification"
        :data-theme="settingsStore.settings.theme"
        class="bg-base-200 absolute w-full h-full overflow-hidden"
    >
        <NotificationWindow />
    </div>

    <div
        v-else
        class="flex overflow-hidden flex-col flex-1 right-0 left-0 h-fill-available"
    >
        <div
            :data-theme="settingsStore.settings.theme"
            data-ld-part="window"
            :data-ld-tabs="layout.tabs"
            :data-ld-dump="layout.dump"
            :data-ld-statusbar="layout.statusbar"
            :data-ld-cli="layout.cli"
            :data-ld-terminal="isTerminal || undefined"
            :data-ld-sidebar="isVerticalSidebar || undefined"
            :class="{
                'space-y-0!': payloadStore.payload.length > 0
            }"
            class="bg-base-200 absolute w-full h-full flex flex-col"
        >
            <div id="context-menu-portal"></div>

            <TerminalTitleBar v-if="screen === 'default' && isTerminal" />
            <TheNavBar
                v-else-if="screen === 'default'"
                has-color
            />
            <div :class="showRail ? 'flex flex-1 min-h-0' : 'contents'">
                <ProjectRail
                    v-if="screen === 'default'"
                    :visible="showRail"
                />
                <div :class="showRail ? 'flex flex-1 flex-col min-w-0 min-h-0' : 'contents'">
                    <div
                        v-if="screen === 'default' && !isTerminal"
                        v-show="
                            macNative &&
                            !onboarding.active &&
                            !pageOpen() &&
                            !(
                                layout.tabs === 'side' ||
                                (layout.tabs !== 'top' &&
                                    layout.tabs !== 'taskbar' &&
                                    settingsStore.settings.screen_layout === 'vertical')
                            )
                        "
                        id="ld-mac-navigation"
                        class="ld-titlebar"
                        data-ld-part="tabs"
                    >
                        <div id="ld-mac-tabs"></div>
                    </div>
                    <WindowsCommandBar
                        v-if="screen === 'default' && winNative && !isTerminal"
                        v-show="!pageOpen()"
                    />
                    <div v-else-if="screen !== 'default'">
                        <div
                            data-ld-part="titlebar"
                            class="ld-titlebar flex text-base-content justify-between items-center px-2 text-center z-100 border-b border-base-content/10"
                        >
                            <div class="w-full nav-bar">&nbsp;</div>
                            <span class="uppercase text-xs font-semibold nav-bar flex items-center whitespace-nowrap"
                                >{{ screen }}<template v-if="windowProject"> · {{ windowProject }}</template></span
                            >
                            <div class="w-full nav-bar">&nbsp;</div>
                        </div>
                    </div>

                    <div
                        v-show="layout.tabs === 'taskbar' && screen === 'default'"
                        data-ld-part="toolbar"
                        class="ld-taskbar-toolbar"
                    >
                        <span>Filter</span>
                        <div id="ld-taskbar-filter"></div>
                    </div>

                    <ThemeMenuBar v-if="layout.menubar && screen === 'default'" />
                    <div
                        v-if="layout.menubar && screen === 'default'"
                        id="ld-theme-tabs"
                        data-ld-part="tabs"
                    ></div>

                    <div class="relative flex flex-1 min-h-0">
                        <div
                            class="isolate flex flex-col flex-1 min-w-0"
                            :inert="pageOpen()"
                        >
                            <main class="relative w-full flex-1 min-h-0 overflow-auto">
                                <!-- Hidden, not unmounted: with glass the page background is see-through. -->
                                <div
                                    class="contents"
                                    :class="{ invisible: pageOpen() }"
                                >
                                    <RouterView :key="$route.fullPath" />
                                </div>
                                <Toasters />
                                <TheUpdateNotification />
                                <XDebugSetupModal v-if="screen === 'default'" />
                            </main>
                        </div>
                        <ThemeBuddyList v-if="layout.sidebar === 'buddies' && screen === 'default'" />
                    </div>
                </div>
            </div>

            <TerminalPromptDock
                v-if="screen === 'default' && isTerminal"
                v-show="!pageOpen()"
            />
            <StatusLine
                v-else-if="screen === 'default'"
                v-show="!pageOpen()"
            />
            <ThemeWink v-if="layout.sidebar === 'buddies' && screen === 'default'" />
            <SettingsPage v-if="settingsPage && screen === 'default'" />
        </div>
    </div>
</template>
