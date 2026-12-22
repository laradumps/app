<script lang="ts" setup>
import { computed, onBeforeMount, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { useScreenStore } from '@/store/screen';
import { useI18nStore } from '@/store/i18n';
import { useI18n } from 'vue-i18n';
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import Screens from '@/components/screen/Screens.vue';
import ScreenContent from '@/components/screen/ScreenContent.vue';
import OnboardingFlow from '@/components/onboarding/OnboardingFlow.vue';
import FirstDumpNotice from '@/components/onboarding/FirstDumpNotice.vue';
import PauseBanner from '@/components/common/PauseBanner.vue';
import { usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';
import XDebugMode from '@/components/xdebug/XDebugMode.vue';
import { useXDebug } from '@/store/xdebug';
import { useSplitPanesStore } from '@/store/split-panes';
import { isSpecialEnvironment } from '@/constants';
import { isKnownScreen } from '@ui/screens';
import DropZones from '@/components/split/DropZones.vue';
import SplitPanes from '@ui/components/SplitPanes.vue';
import IconButton from '@ui/components/IconButton.vue';
import { XMarkIcon } from '@heroicons/vue/24/outline';
import { useCurrentProject } from '@ui/stores/current-project';
import { useIpcHandlers } from '@/composables/useIpcHandlers';
import { groupByTime } from '@ui/utils/dumpGrouping';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useMacNative } from '@/composables/useMacNative';
import { modKey, useNativeSkin } from '@ui/composables/useWindowsNative';
import { sidebarCollapsed } from '@/composables/useSidebarState';
import { useOnboardingStore } from '@/store/onboarding';

const screenStore = useScreenStore();
const payloadStore = usePayloadStore();
const settingsStore = useSettingsStore();
const xDebugStore = useXDebug();
const splitPanesStore = useSplitPanesStore();
const onboarding = useOnboardingStore();
const currentProjectStore = useCurrentProject();
const localeStore = useI18nStore();
const { locale } = useI18n({ useScope: 'global' });
const { layout: themeLayout, isTerminal } = useThemeLayout();

const {
    environments,
    yamlConfig,
    inScreenWindow,
    payloadScreen,
    logScreen,
    xdebugMode,
    dumpsBagFiltered,
    toggleScreen,
    openScreenWindow,
    handleEnvironmentSelected,
    handleRemoveEnvironmentScreen,
    enableTailLog,
    disableTailLog,
    registerListeners,
    clearListeners
} = useIpcHandlers();

const isVerticalLayout = computed(
    () =>
        !isTerminal.value &&
        (themeLayout.value.tabs === 'side' ||
            (themeLayout.value.tabs !== 'top' &&
                themeLayout.value.tabs !== 'taskbar' &&
                settingsStore.settings.screen_layout === 'vertical'))
);
const hasNavbar = new URLSearchParams(window.location.search).get('screen') === 'default';
const tabsInPlace = computed(() => isVerticalLayout.value || !hasNavbar);
const macNative = useMacNative();
const nativeSkin = useNativeSkin();
const tabsTarget = computed(() => {
    if (isTerminal.value) return '#ld-terminal-tabs';
    if (themeLayout.value.tabs === 'taskbar') return '#ld-taskbar-tabs';
    if (macNative.value) return '#ld-mac-tabs';
    if (themeLayout.value.menubar && !isVerticalLayout.value) return '#ld-theme-tabs';
    return '#navbar-views';
});

watch(
    () => currentProjectStore.projectInfo,
    (newProject, oldProject) => {
        if (newProject && newProject.path !== oldProject?.path) {
            environments.value.forEach((env) => {
                if (!isSpecialEnvironment(env.value) && !payloadStore.get(env.value).length) {
                    screenStore.remove(env.value);
                }
            });
            environments.value = [];
            window.ipcRenderer.send('storage.get-yaml', newProject.path);
        }
    }
);

watch(
    () => settingsStore.settings.tail_log_enabled,
    (enabled) => {
        if (enabled) {
            enableTailLog();
        } else {
            disableTailLog();
        }
    }
);

onBeforeMount(() => {
    locale.value = localeStore.value;
});

const onTabKeys = (event: KeyboardEvent) => {
    if ((!nativeSkin.value && !isTerminal.value) || !hasNavbar || event.altKey) return;
    const names = screenStore.allVisible().map((screen) => screen.screen_name);
    if (!names.length) return;
    let next: string | undefined;
    if (modKey(event) && !(macNative.value && event.ctrlKey) && /^[1-9]$/.test(event.key)) {
        next = event.key === '9' ? names[names.length - 1] : names[Number(event.key) - 1];
    } else if (event.ctrlKey && !event.metaKey && event.key === 'Tab') {
        const step = event.shiftKey ? -1 : 1;
        next = names[(names.indexOf(screenStore.screen) + step + names.length) % names.length];
    }
    if (!next) return;
    event.preventDefault();
    if (next !== screenStore.screen) toggleScreen(next, true);
};

onBeforeUnmount(() => {
    clearListeners();
    window.removeEventListener('keydown', onTabKeys);
});

onMounted(() => {
    registerListeners();
    window.addEventListener('keydown', onTabKeys);
});

const group = (items) => groupByTime(items, 'second');

const groupedDumps = computed(() => group(dumpsBagFiltered.value));

const groupedSplitDumps = computed(() => {
    if (!splitPanesStore.splitConfig?.screenName) {
        return {};
    }
    return group(payloadStore.get(splitPanesStore.splitConfig.screenName));
});

const screenWindowItems = computed(() => {
    if (!inScreenWindow.value) return [];
    const screen = inScreenWindow.value;
    if (screen === 'logs') return logScreen.value;
    return payloadScreen.value ?? [];
});

const groupedScreenWindowDumps = computed(() =>
    isKnownScreen(inScreenWindow.value ?? '') ? {} : group(screenWindowItems.value)
);

const handleSplitScreen = (screenName: string, orientation: 'vertical' | 'horizontal') => {
    if (!screenName) return;

    const previousSplitScreen = splitPanesStore.splitConfig?.screenName;
    if (previousSplitScreen && previousSplitScreen !== screenName) {
        screenStore.toggleVisible(previousSplitScreen);
    }

    splitPanesStore.setSplit(screenName, orientation);
    settingsStore.setSplitPaneScreen(screenName, orientation);
    screenStore.hidden(screenName);
    if (screenStore.screen === screenName) {
        const nextScreen = screenStore.getNext(screenName);
        if (nextScreen) {
            toggleScreen(nextScreen.screen_name, true);
        }
    }
};

const handleSplitResize = ({ splitPosition }: { splitPosition: number }) => {
    settingsStore.setSplitPaneSize(splitPosition);
};

const handleCloseSplit = () => {
    const splitScreenName = splitPanesStore.splitConfig?.screenName;
    splitPanesStore.clearSplit();
    settingsStore.setSplitPaneScreen(null);
    if (splitScreenName) {
        screenStore.toggleVisible(splitScreenName);
        toggleScreen(splitScreenName, true);
    }
};

const splitEmptyCount = ref(0);
const splitActive = computed(() => Boolean(splitPanesStore.splitConfig?.active));
provide('sharedBackdrop', {
    active: splitActive,
    mount: () => {
        splitEmptyCount.value += 1;
        return () => {
            splitEmptyCount.value = Math.max(0, splitEmptyCount.value - 1);
        };
    }
});
</script>

<template>
    <div
        :class="{ absolute: !inScreenWindow }"
        class="flex overflow-hidden flex-col flex-1 right-0 left-0 h-fill-available"
    >
        <DropZones />

        <div
            v-if="inScreenWindow"
            class="mt-3 h-[calc(100vh-3.125rem)] w-screen text-base flex flex-col"
        >
            <PauseBanner />
            <div
                data-ld-part="screen-stage"
                class="flex-1 min-h-0"
                :class="isKnownScreen(inScreenWindow) ? 'overflow-hidden' : 'overflow-y-auto'"
            >
                <ScreenContent
                    :screen-name="inScreenWindow"
                    mode="screen-window"
                    extra-class="w-full h-full min-h-0 text-base"
                    :yaml-config="yamlConfig"
                    :screen-window-items="screenWindowItems"
                    :dumps-bag-filtered="isKnownScreen(inScreenWindow) ? undefined : screenWindowItems"
                    :grouped-dumps="groupedScreenWindowDumps"
                />
            </div>
        </div>

        <div v-else>
            <XDebugMode
                v-if="xdebugMode && xDebugStore.current && xDebugStore.current.project_path"
                class="z-60"
            />

            <div
                v-show="!(xdebugMode && xDebugStore.current && xDebugStore.current.project_path)"
                class="contents"
            >
                <div
                    v-if="splitPanesStore.splitConfig?.active && !onboarding.active"
                    :data-ld-split="splitPanesStore.splitConfig.orientation"
                    class="absolute inset-0 isolate flex flex-col overflow-hidden"
                >
                <AmbientBackdrop v-if="splitEmptyCount > 0" />
                <SplitPanes
                    :orientation="splitPanesStore.splitConfig.orientation"
                    :initial-split="settingsStore.settings.split_pane_size ?? 50"
                    @close="handleCloseSplit"
                    @resize="handleSplitResize"
                >
                    <template #pane-a>
                        <div class="flex flex-col h-full min-h-0">
                            <div
                                class="shrink-0 z-380"
                                :data-ld-part="isVerticalLayout ? 'sidebar' : undefined"
                                :class="{ 'flex h-12 px-1.5 items-center': isVerticalLayout }"
                            >
                                <Teleport
                                    defer
                                    :to="tabsTarget"
                                    :disabled="tabsInPlace"
                                >
                                    <Screens
                                        class="flex-1 min-w-0"
                                        :environments="environments"
                                        :in-navbar="!tabsInPlace"
                                        :yaml-config="yamlConfig"
                                        @toggleScreen="toggleScreen"
                                        @splitScreen="handleSplitScreen"
                                        @environmentSelected="handleEnvironmentSelected"
                                        @removeEnvironmentScreen="handleRemoveEnvironmentScreen"
                                        @openScreenWindow="openScreenWindow"
                                    />
                                </Teleport>
                            </div>
                            <div
                                data-ld-part="screen-stage"
                                class="flex flex-col flex-1 min-h-0"
                                :class="isKnownScreen(screenStore.screen) ? 'overflow-hidden' : 'overflow-auto'"
                            >
                                <ScreenContent
                                    :screen-name="screenStore.screen"
                                    mode="split-pane"
                                    extra-class="w-full h-full min-h-0 text-base"
                                    :yaml-config="yamlConfig"
                                    :dumps-bag-filtered="dumpsBagFiltered"
                                    :grouped-dumps="groupedDumps"
                                    :empty-screen-exclude="['logs', 'profiler']"
                                />
                            </div>
                        </div>
                    </template>

                    <template #pane-b>
                        <div class="flex flex-col h-full min-h-0 overflow-hidden">
                            <div
                                class="shrink-0 h-8 flex items-center justify-between pl-3 pr-1.5 border-b border-base-content/10 bg-base-200/35 text-ld-xs font-medium text-base-content/75 capitalize"
                            >
                                {{ splitPanesStore.splitConfig.screenName.replace(/_/g, ' ') }}
                                <IconButton
                                    label="Close split"
                                    variant="danger"
                                    @click="handleCloseSplit"
                                >
                                    <XMarkIcon class="w-4 h-4" />
                                </IconButton>
                            </div>
                            <div
                                data-ld-part="screen-stage"
                                class="flex flex-col flex-1 min-h-0"
                                :class="
                                    isKnownScreen(splitPanesStore.splitConfig.screenName)
                                        ? 'overflow-hidden'
                                        : 'overflow-auto'
                                "
                            >
                                <ScreenContent
                                    :screen-name="splitPanesStore.splitConfig.screenName"
                                    mode="split-pane"
                                    extra-class="w-full h-full min-h-0 text-base"
                                    :yaml-config="yamlConfig"
                                    :open-screen-window="openScreenWindow"
                                    :dumps-bag-filtered="dumpsBagFiltered"
                                    :grouped-dumps="groupedSplitDumps"
                                />
                            </div>
                        </div>
                    </template>
                </SplitPanes>
            </div>

            <div v-else>
                <div class="flex flex-col flex-1 absolute inset-0 overflow-hidden">
                    <main
                        class="flex flex-1 h-full min-h-0"
                        :class="isVerticalLayout ? 'flex-row' : 'flex-col'"
                    >
                        <div
                            v-show="!isVerticalLayout || (!sidebarCollapsed && !onboarding.active)"
                            :data-ld-part="isVerticalLayout ? 'sidebar' : undefined"
                            :class="
                                isVerticalLayout
                                    ? 'ld-screens-sidebar shrink-0 z-50 flex flex-col h-full w-50 px-2 py-2 bg-base-200/75 border-r border-base-content/10'
                                    : ''
                            "
                        >
                            <Teleport
                                defer
                                :to="tabsTarget"
                                :disabled="tabsInPlace"
                            >
                                <Screens
                                    class="flex-1 min-w-0"
                                    :environments="environments"
                                    :in-navbar="!tabsInPlace"
                                    :yaml-config="yamlConfig"
                                    @toggleScreen="toggleScreen"
                                    @splitScreen="handleSplitScreen"
                                    @environmentSelected="handleEnvironmentSelected"
                                    @removeEnvironmentScreen="handleRemoveEnvironmentScreen"
                                    @openScreenWindow="openScreenWindow"
                                />
                            </Teleport>
                        </div>
                        <div class="flex flex-col flex-1 min-w-0 min-h-0">
                            <div
                                data-ld-part="screen-stage"
                                class="flex flex-col flex-1 min-h-0"
                                :class="isKnownScreen(screenStore.screen) ? 'overflow-hidden' : 'overflow-y-auto'"
                            >
                                <OnboardingFlow
                                    v-if="onboarding.active"
                                    class="min-h-0 flex-1"
                                />
                                <template v-else>
                                    <FirstDumpNotice
                                        v-if="
                                            onboarding.celebrating &&
                                            screenStore.screen === 'home' &&
                                            payloadStore.get('home').length > 0
                                        "
                                    />
                                    <ScreenContent
                                        :screen-name="screenStore.screen"
                                        mode="normal"
                                        :yaml-config="yamlConfig"
                                        extra-class="w-full h-full min-h-0 text-base"
                                        :open-screen-window="openScreenWindow"
                                        :dumps-bag-filtered="dumpsBagFiltered"
                                        :grouped-dumps="groupedDumps"
                                        :empty-screen-exclude="['logs', 'profiler']"
                                    />
                                </template>
                            </div>
                        </div>
                    </main>
                </div>
            </div>
            </div>
        </div>
    </div>
</template>
