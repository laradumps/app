<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { closePages, pageOpen } from '@/composables/usePages';
import { useMacNative } from '@/composables/useMacNative';
import NavBarProjectSwitcher from '@/components/navbar/NavBarProjectSwitcher.vue';
import { useViewSummary } from '@/composables/useActiveView';
import { useWindowsNative } from '@ui/composables/useWindowsNative';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useSSHStore } from '@/store/ssh';
import { useXDebug } from '@/store/xdebug';
import { usePausePayloadStore } from '@/store/pauses';
import { useAlwaysOnTop } from '@/composables/useAlwaysOnTop';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { sidebarCollapsed, sidebarProjectHost, toggleSidebarCollapsed } from '@/composables/useSidebarState';
import { isViewer } from '../../../shared/platform';
import { ChevronLeftIcon } from '@heroicons/vue/24/outline';
import IconPin from '@/components/Icons/IconPin.vue';
import IconPlug from '@/components/Icons/IconPlug.vue';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';
import NavBarMCP from '@/components/navbar/NavBarMCP.vue';
import SshChip from '@/components/navbar/SshChip.vue';

const platform = ref('');
const macNative = useMacNative();
const winNative = useWindowsNative();
const screenStore = useScreenStore();
const sshStore = useSSHStore();
const xDebugStore = useXDebug();
const pauseStore = usePausePayloadStore();
const { isAlwaysOnTop, toggleAlwaysOnTop } = useAlwaysOnTop('main');
const hasActiveConnection = computed(() => Boolean(sshStore.listenId || xDebugStore.active));

const settingsStore = useSettingsStore();
const { layout: themeLayout, isTerminal } = useThemeLayout();
const isVerticalMode = computed(
    () =>
        !isTerminal.value &&
        (themeLayout.value.tabs === 'side' ||
            (themeLayout.value.tabs !== 'top' &&
                themeLayout.value.tabs !== 'taskbar' &&
                settingsStore.settings.screen_layout === 'vertical'))
);
const isXdebugOpen = computed(() => Boolean(xDebugStore.active && xDebugStore.current?.project_path));
const isSidebarShown = computed(
    () => isVerticalMode.value && !sidebarCollapsed.value && !pageOpen() && !isXdebugOpen.value
);
const activeScreenTitle = computed(() => {
    const raw = screenStore.screen || 'home';
    return raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
});
const titlebarHeight = 40;
const trafficLightPosition = {
    x: 14,
    y: Math.round((titlebarHeight - 12) / 2)
};
const trafficLightSpace = computed(() =>
    platform.value === 'darwin' ? { marginInlineStart: 'var(--ld-traffic-light-space, 4.6rem)' } : undefined
);

const { canClear } = useViewSummary();
const clearShortcut = computed(() => settingsStore.settings.shortcuts?.clear_screen?.originalValue ?? '⌘L');
const openConnectionsMenu = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(new CustomEvent('ld-open-connections', { detail: { x: rect.left, y: rect.bottom + 4 } }));
};
const openMoreMenu = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(new CustomEvent('ld-open-commands', { detail: { x: rect.left, y: rect.bottom + 4 } }));
};
const clearScreen = () => window.dispatchEvent(new Event('ld-clear-screen'));

const onPlatformReply = (_event: unknown, args: any) => {
    platform.value = args;
};

watch(
    platform,
    (currentPlatform) => {
        if (currentPlatform === 'darwin') {
            window.ipcRenderer.send('main:set-traffic-lights-position', trafficLightPosition);
        }
    },
    { immediate: true }
);

onMounted(() => {
    window.ipcRenderer.send('platform');
    window.ipcRenderer.on('platform.reply', onPlatformReply);
});

onUnmounted(() => {
    window.ipcRenderer.removeListener('platform.reply', onPlatformReply);
});
</script>

<template>
    <div
        data-ld-part="titlebar"
        class="ld-titlebar relative flex text-base-content items-center gap-2 px-3 shrink-0 z-100 border-b border-base-content/10"
        :class="{ 'ld-titlebar-page': pageOpen(), 'ld-mac-toolbar': macNative, 'ld-win-titlebar': winNative }"
        :style="{ height: titlebarHeight + 'px' }"
    >
        <!-- v-show: HomeView teleports the dump tabs and actions here and stays mounted under a page. -->
        <div
            v-if="winNative"
            v-show="!pageOpen()"
            class="ld-win-project flex items-center min-w-0 shrink-0"
        >
            <NavBarProjectSwitcher variant="title" />
        </div>
        <div
            v-show="!pageOpen() && !macNative"
            id="navbar-views"
            class="flex items-center self-stretch min-w-0"
            :style="trafficLightSpace"
        ></div>
        <!-- Left Sidebar collapse/expand button (Finder-style) -->
        <button
            v-if="isVerticalMode && !pageOpen() && !isXdebugOpen"
            type="button"
            class="relative z-10 [-webkit-app-region:no-drag] grid place-items-center size-7 rounded-md text-base-content/60 hover:bg-base-content/8 hover:text-base-content cursor-pointer shrink-0 transition-colors"
            :style="
                macNative
                    ? isSidebarShown
                        ? { position: 'absolute', left: '10.25rem' }
                        : trafficLightSpace
                    : undefined
            "
            :title="sidebarCollapsed ? 'Show Sidebar' : 'Hide Sidebar'"
            :aria-label="sidebarCollapsed ? 'Show Sidebar' : 'Hide Sidebar'"
            :aria-pressed="!sidebarCollapsed"
            @click="toggleSidebarCollapsed()"
        >
            <svg
                class="size-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                <rect
                    x="3"
                    y="4"
                    width="18"
                    height="16"
                    rx="2"
                />
                <line
                    x1="9"
                    y1="4"
                    x2="9"
                    y2="20"
                />
            </svg>
        </button>

        <!-- Single permanently-mounted ProjectSwitcher: teleports cleanly into the Left Sidebar once its host DOM node mounts. -->
        <div
            v-if="macNative"
            v-show="!pageOpen() && !isSidebarShown"
            class="flex items-center min-w-0"
            :style="isVerticalMode ? undefined : trafficLightSpace"
        >
            <Teleport
                :to="sidebarProjectHost ?? 'body'"
                :disabled="!isSidebarShown || !sidebarProjectHost"
            >
                <NavBarProjectSwitcher variant="title" />
            </Teleport>
        </div>
        <div
            v-if="macNative && isSidebarShown"
            class="flex items-center min-w-0"
            style="margin-inline-start: 12.25rem"
        >
            <span class="text-ld-md font-semibold text-base-content select-none truncate">{{
                activeScreenTitle
            }}</span>
        </div>
        <button
            v-if="pageOpen()"
            type="button"
            class="relative z-10 [-webkit-app-region:no-drag] grid place-items-center size-7 rounded-md text-base-content/60 hover:bg-base-content/5 hover:text-base-content cursor-pointer"
            :style="trafficLightSpace"
            :aria-label="$t('menu.back')"
            :title="$t('menu.back')"
            data-testid="page-back"
            @click="closePages()"
        >
            <ChevronLeftIcon class="size-4" />
        </button>
        <h1
            v-if="pageOpen()"
            class="ld-page-title absolute left-1/2 -translate-x-1/2 text-ld-md font-semibold pointer-events-none select-none"
        >
            {{ $t('settings.settings') }}
        </h1>

        <div class="ld-mac-spacer flex-1 self-stretch min-w-20 select-none [-webkit-app-region:drag]"></div>

        <div
            v-if="macNative"
            v-show="!pageOpen()"
            class="contents"
        >
            <SshChip />
            <NavBarMCP />
        </div>
        <div
            v-show="!pageOpen()"
            id="navbar-actions"
            class="flex items-center"
        ></div>

        <div
            v-show="!pageOpen()"
            class="contents"
        >
            <div
                v-if="macNative"
                id="ld-mac-search"
                class="ld-mac-search"
            ></div>
            <div
                v-if="macNative"
                class="ld-mac-group"
                role="toolbar"
            >
                <button
                    type="button"
                    :aria-pressed="pauseStore.is_paused"
                    :title="pauseStore.is_paused ? 'Resume dumps (⌘P)' : 'Pause dumps (⌘P)'"
                    :aria-label="pauseStore.is_paused ? 'Resume' : 'Pause'"
                    @click="pauseStore.toggle()"
                >
                    <ToolbarIcon
                        :name="pauseStore.is_paused ? 'play' : 'pause'"
                        class="size-3.5"
                    />
                </button>
                <button
                    v-if="!isViewer"
                    type="button"
                    :title="`${$t('clear_screen')} (${clearShortcut})`"
                    :aria-label="$t('clear_screen')"
                    :disabled="!canClear"
                    @click="clearScreen"
                >
                    <ToolbarIcon
                        name="trash"
                        class="size-3.5"
                    />
                </button>
            </div>
            <div
                v-if="macNative"
                class="ld-mac-group"
                role="toolbar"
            >
                <button
                    type="button"
                    :aria-pressed="isAlwaysOnTop"
                    :title="$t('always_on_top')"
                    :aria-label="$t('always_on_top')"
                    @click="toggleAlwaysOnTop()"
                >
                    <IconPin
                        class="size-3.5"
                        :active="isAlwaysOnTop"
                    />
                </button>
                <button
                    type="button"
                    title="Connections (Xdebug, SSH, MCP, Lens)"
                    aria-label="Connections"
                    aria-haspopup="menu"
                    @click="openConnectionsMenu"
                >
                    <span class="relative inline-flex items-center">
                        <IconPlug class="size-3.5" />
                        <span
                            v-if="hasActiveConnection"
                            class="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-success"
                        />
                    </span>
                </button>
                <button
                    type="button"
                    title="More & Settings (⌘,)"
                    aria-label="More"
                    aria-haspopup="menu"
                    @click="openMoreMenu"
                >
                    <ToolbarIcon
                        name="dots"
                        class="size-3.5"
                    />
                </button>
            </div>
        </div>
    </div>
</template>
