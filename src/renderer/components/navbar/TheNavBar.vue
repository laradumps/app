<script setup lang="ts">
import { computed } from 'vue';
import { pageOpen } from '@/composables/usePages';
import { useMacNative } from '@/composables/useMacNative';
import { useTabRow } from '@/composables/useTabRow';
import NavBarProjectSwitcher from '@/components/navbar/NavBarProjectSwitcher.vue';
import { useViewSummary } from '@/composables/useActiveView';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useWindowsNative } from '@ui/composables/useWindowsNative';
import { useSettingsStore } from '@ui/stores/settings';
import { useSSHStore } from '@/store/ssh';
import { useXDebug } from '@/store/xdebug';
import { usePausePayloadStore } from '@/store/pauses';
import { useAlwaysOnTop } from '@/composables/useAlwaysOnTop';
import { appPlatform, isViewer } from '../../../shared/platform';
import IconPin from '@/components/Icons/IconPin.vue';
import IconPlug from '@/components/Icons/IconPlug.vue';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';
import { useMcpStatus } from '@/composables/useMcpStatus';
import RailToggle from '@/components/navbar/RailToggle.vue';
import { useProjectRail } from '@/composables/useProjectRail';
import SshChip from '@/components/navbar/SshChip.vue';
import ProjectInfo from '@/components/navbar/ProjectInfo.vue';
import ColorFilter from '@/components/navbar/ColorFilter.vue';

const { isTerminal } = useThemeLayout();
const macNative = useMacNative();
const tabRow = useTabRow();
const { canCollapse } = useProjectRail();
const winNative = useWindowsNative();
const sshStore = useSSHStore();
const xDebugStore = useXDebug();
const pauseStore = usePausePayloadStore();
const { isAlwaysOnTop, toggleAlwaysOnTop } = useAlwaysOnTop('main');
const hasActiveConnection = computed(() => Boolean(sshStore.listenId || xDebugStore.active));
const { failed: mcpFailed } = useMcpStatus();

const settingsStore = useSettingsStore();
const titlebarHeight = 40;
const trafficLightPosition = {
    x: 14,
    y: Math.round((titlebarHeight - 12) / 2)
};
const isMac = !isViewer && appPlatform === 'darwin';
const trafficLightSpace = isMac ? { marginInlineStart: 'var(--ld-traffic-light-space, 4.6rem)' } : undefined;
if (isMac) window.ipcRenderer.send('main:set-traffic-lights-position', trafficLightPosition);

const { canClear } = useViewSummary();
const clearShortcut = computed(() => settingsStore.settings.shortcuts?.clear_screen?.originalValue ?? '⌘L');
const openConnectionsMenu = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(
        new CustomEvent('ld-open-connections', { detail: { x: rect.left, right: rect.right, y: rect.bottom + 4 } })
    );
};
const openMoreMenu = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(
        new CustomEvent('ld-open-commands', { detail: { x: rect.left, right: rect.right, y: rect.bottom + 4 } })
    );
};
const clearScreen = () => window.dispatchEvent(new Event('ld-clear-screen'));
</script>

<template>
    <div
        data-ld-part="titlebar"
        class="ld-titlebar relative flex text-base-content items-center gap-2 px-3 shrink-0 z-100 border-b border-base-content/10"
        :class="{ 'ld-titlebar-page': pageOpen(), 'ld-mac-toolbar': macNative, 'ld-win-titlebar': winNative }"
        :style="{ height: titlebarHeight + 'px' }"
    >
        <RailToggle
            v-if="canCollapse"
            v-show="!pageOpen()"
            :style="trafficLightSpace"
        />
        <!-- v-show: HomeView teleports the dump tabs and actions here and stays mounted under a page. -->
        <div
            v-if="winNative"
            v-show="!pageOpen()"
            class="ld-win-project flex items-center gap-2 min-w-0 shrink-0"
        >
            <NavBarProjectSwitcher variant="title" />
            <ProjectInfo />
        </div>
        <div
            v-show="!pageOpen() && !macNative"
            id="navbar-views"
            class="flex items-center self-stretch min-w-0"
            :style="canCollapse ? undefined : trafficLightSpace"
        ></div>
        <div
            v-if="macNative"
            v-show="!pageOpen()"
            class="flex items-center gap-2 min-w-0"
            :style="canCollapse ? undefined : trafficLightSpace"
        >
            <NavBarProjectSwitcher variant="title" />
            <ProjectInfo />
        </div>
        <div class="ld-mac-spacer flex-1 self-stretch min-w-20 select-none [-webkit-app-region:drag]"></div>

        <div
            v-if="macNative"
            v-show="!pageOpen()"
            class="contents"
        >
            <SshChip />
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
            <ProjectInfo
                v-if="!macNative && !winNative && !isTerminal"
                align-end
            />
            <ColorFilter v-if="!winNative" />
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
                    :title="mcpFailed ? 'MCP Server could not start' : 'Connections (Xdebug, SSH, MCP, Lens)'"
                    aria-label="Connections"
                    aria-haspopup="menu"
                    @click="openConnectionsMenu"
                >
                    <span class="relative inline-flex items-center">
                        <IconPlug class="size-3.5" />
                        <span
                            v-if="mcpFailed || hasActiveConnection"
                            class="absolute -top-0.5 -right-0.5 size-1.5 rounded-full"
                            :class="mcpFailed ? 'bg-error' : 'bg-success'"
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
            <div
                v-if="tabRow"
                id="ld-mac-add-tab"
                class="ld-mac-group empty:hidden!"
            ></div>
            <div
                v-if="winNative"
                id="ld-win-tools"
                class="contents"
            ></div>
        </div>
    </div>
</template>
