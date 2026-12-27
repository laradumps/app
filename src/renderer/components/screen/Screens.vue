<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, useAttrs, watch } from 'vue';

defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
import { useScreenStore } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useSettingsStore } from '@ui/stores/settings';
import EnvironmentDropdown from './EnvironmentDropdown.vue';
import SidebarStatus from './SidebarStatus.vue';
import type { Environment } from '../../../main/storage';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, Squares2X2Icon, XMarkIcon } from '@heroicons/vue/20/solid';
import { screenIcon } from './screen-icons';
import { isSpecialEnvironment } from '@/constants';
import { matchesScreenSearch } from '@ui/utils/searchMatchers';
import { useScreenLists } from '@/composables/useScreenLists';
import { useAppMenus } from '@/composables/useAppMenus';
import { useMacNative } from '@/composables/useMacNative';
import { useTabDrag } from '@/composables/useTabDrag';
import { useTabOverflow } from '@/composables/useTabOverflow';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { appPlatform } from '../../../shared/platform';
import { sidebarProjectHost } from '@/composables/useSidebarState';
import { pageOpen } from '@/composables/usePages';
import { useOnboardingStore } from '@/store/onboarding';
import { useCurrentProject } from '@ui/stores/current-project';

const props = defineProps<{
    environments?: Environment[];
    inNavbar?: boolean;
    yamlConfig?: Record<string, any>;
}>();

const emit = defineEmits([
    'toggleScreen',
    'splitScreen',
    'environmentSelected',
    'removeEnvironmentScreen',
    'openScreenWindow'
]);

const screenStore = useScreenStore();
const splitPanesStore = useSplitPanesStore();
const globalSearchStore = useGlobalSearchStore();
const onboarding = useOnboardingStore();
const settingsStore = useSettingsStore();

const { layout: themeLayout, isTerminal } = useThemeLayout();
const isVertical = computed(
    () =>
        !isTerminal.value &&
        (themeLayout.value.tabs === 'side' ||
            (themeLayout.value.tabs !== 'top' &&
                themeLayout.value.tabs !== 'taskbar' &&
                settingsStore.settings.screen_layout === 'vertical'))
);
const showIcons = computed(() => settingsStore.settings.show_screen_icons === true);

const showEnvironmentDropdown = ref(false);
const tablistRef = ref<HTMLElement | null>(null);

// Context menu
const contextMenu = ref<{ visible: boolean; x: number; y: number; screenName: string }>({
    visible: false,
    x: 0,
    y: 0,
    screenName: ''
});

const screensWithNewWindow = ['logs'];

const canSplit = computed(() => navigableScreens().length > 1);

const tabActions = (name: string) =>
    [
        isClosable(name) ? [{ id: 'close', label: 'Close Tab', run: () => closeTab(name) }] : [],
        canSplit.value
            ? [
                  { id: 'split:vertical', label: 'Split Right', run: () => emit('splitScreen', name, 'vertical') },
                  { id: 'split:horizontal', label: 'Split Bottom', run: () => emit('splitScreen', name, 'horizontal') }
              ]
            : [],
        screensWithNewWindow.includes(name)
            ? [{ id: 'window', label: 'Open in New Window', run: () => emit('openScreenWindow', name) }]
            : []
    ].filter((group) => group.length > 0);

const onTabContextMenu = async (e: MouseEvent, screenName: string) => {
    const groups = tabActions(screenName);
    if (!groups.length) return;
    e.preventDefault();

    if (nativeSkin.value) {
        const picked = await window.ipcRenderer.invoke('menu:popup', {
            items: groups.flatMap((group, index) => [
                ...(index ? [{ separator: true }] : []),
                ...group.map(({ id, label }) => ({ id, label }))
            ])
        });
        groups
            .flat()
            .find((action) => action.id === picked)
            ?.run();
        return;
    }

    contextMenu.value = { visible: true, x: e.clientX, y: e.clientY, screenName };
};

const closeContextMenu = () => {
    contextMenu.value.visible = false;
};

const setSidebarProjectHost = (el: unknown) => {
    sidebarProjectHost.value = el instanceof HTMLElement ? el : null;
};

const handleClickOutside = (e: MouseEvent) => {
    if (!(e.target as HTMLElement).closest('.screen-context-menu')) {
        closeContextMenu();
    }
};

const navigableScreens = () => screenStore.allVisible().filter((screen) => !isScreenInSplit(screen.screen_name));

const navigateScreens = (direction: 1 | -1) => {
    const list = navigableScreens();
    if (list.length <= 1) return;

    const currentIndex = list.findIndex((screen) => screen.screen_name === screenStore.screen);
    const nextIndex = (currentIndex + direction + list.length) % list.length;
    emit('toggleScreen', list[nextIndex].screen_name);
};

const focusActiveTab = () => {
    nextTick(() => tablistRef.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
};

watch(
    () => screenStore.screen,
    () =>
        nextTick(() =>
            tablistRef.value
                ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
                ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        )
);

const onKeydownNavigate = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable))
    ) {
        return;
    }

    const keys: Record<string, 1 | -1> = isVertical.value
        ? { ArrowDown: 1, ArrowUp: -1 }
        : { ArrowRight: 1, ArrowLeft: -1 };
    const direction = keys[e.key];
    if (!direction) return;

    e.preventDefault();
    navigateScreens(direction);
    if (target?.closest('[role="tab"]')) focusActiveTab();
};

onMounted(() => {
    document.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', onKeydownNavigate);
});
onUnmounted(() => {
    sidebarProjectHost.value = null;
    document.removeEventListener('click', handleClickOutside);
    window.removeEventListener('keydown', onKeydownNavigate);
});

const onWheelScroll = (e: WheelEvent) => {
    if (!tablistRef.value || isVertical.value) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    tablistRef.value.scrollLeft += delta;
};

const availableEnvironments = computed(() => {
    if (!props.environments) return [];

    const ignoredEnvironment = isSpecialEnvironment;
    return props.environments
        .filter((env) => !env.selected && !ignoredEnvironment(env.value) && !screenStore.get(env.value))
        .sort((a, b) => a.value.localeCompare(b.value));
});

const viewItems = computed(() =>
    (props.environments ?? [])
        .filter((env) => !isSpecialEnvironment(env.value))
        .sort((a, b) => a.value.localeCompare(b.value))
);

const macNative = useMacNative();
const nativeSkin = useNativeSkin();
const currentProjectStore = useCurrentProject();
const onlyHome = computed(() => {
    const visible = screenStore.allVisible();
    return (
        !isVertical.value &&
        !isTerminal.value &&
        themeLayout.value.tabs !== 'taskbar' &&
        visible.length === 1 &&
        visible[0].screen_name === 'home'
    );
});
const { lensOn, toggleLens } = useAppMenus(() => props.yamlConfig);

const useNativePopup = computed(
    () => nativeSkin.value || (isTerminal.value && (appPlatform === 'darwin' || appPlatform === 'win32'))
);

const toggleEnvironmentDropdown = async (event: MouseEvent) => {
    if (!useNativePopup.value) {
        showEnvironmentDropdown.value = !showEnvironmentDropdown.value;
        return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        x: rect.left,
        y: rect.bottom + 4,
        items: [
            { label: 'Add / Toggle Tab', enabled: false },
            ...viewItems.value.map((env) => ({
                id: env.value,
                label: formattedScreenName(env.value),
                checked: Boolean(screenStore.get(env.value))
            }))
        ]
    });
    const env = viewItems.value.find((item) => item.value === picked);
    if (!env) return;
    if (screenStore.get(env.value)) closeTab(env.value);
    else onEnvironmentSelected(env);
};

const onEnvironmentSelected = (environment) => {
    emit('environmentSelected', environment);
    showEnvironmentDropdown.value = false;
};

const BUILT_IN_SCREENS = ['home', 'logs', 'profiler', 'xdebug_inspector'];

const isEnvironmentScreen = (screenName) => {
    return (
        !BUILT_IN_SCREENS.includes(screenName.toLowerCase()) ||
        props.environments?.some((env) => env.value === screenName) ||
        false
    );
};

const removeEnvironmentScreen = (screenName) => {
    emit('removeEnvironmentScreen', screenName);
};

const isClosable = (screenName) => isEnvironmentScreen(screenName);
const closeTab = (screenName) => removeEnvironmentScreen(screenName);
const closeTitle = () => 'Close view · turns the observer off';

const { draggingScreen, onTabPointerDown, wasDragged } = useTabDrag({
    tablist: tablistRef,
    isVertical,
    canSplit,
    labelOf: (screenName) => formattedScreenName(screenName),
    onSplit: (screenName, orientation) => emit('splitScreen', screenName, orientation)
});

const onTabClick = (screenName: string) => {
    if (!wasDragged()) emit('toggleScreen', screenName);
};

const { screenLists } = useScreenLists();

const screenCounts = computed(() => {
    const term = globalSearchStore.search.toLowerCase().trim();
    const result: Record<string, string> = {};

    for (const [name, list] of Object.entries(screenLists.value)) {
        const count = term ? list.filter((item) => matchesScreenSearch(name, item, term)).length : list.length;
        result[name] = count > 0 ? `${count}` : '';
    }

    return result;
});

const splitScreenName = computed(() =>
    splitPanesStore.splitConfig?.active ? splitPanesStore.splitConfig.screenName : null
);

const isScreenInSplit = (screenName: string) => {
    return splitScreenName.value === screenName;
};

const formattedScreenName = (name: string) => {
    return name
        .split(/[\s_]+/) // Split by spaces or underscores
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
};

const seenCounts = ref<Record<string, number>>({});

const screenSizes = computed(() =>
    Object.fromEntries(Object.entries(screenLists.value).map(([name, list]) => [name, list.length]))
);

watch(
    [screenSizes, () => screenStore.screen, splitScreenName],
    () => {
        for (const [name, size] of Object.entries(screenSizes.value)) {
            const seen = seenCounts.value[name];
            const onScreen = name === screenStore.screen || name === splitScreenName.value;

            if (seen === undefined || onScreen || size < seen) {
                seenCounts.value[name] = size;
            }
        }
    },
    { immediate: true }
);

const hasUnseen = (name: string) => (screenSizes.value[name] ?? 0) > (seenCounts.value[name] ?? 0);

const { hiddenUnseen, tabOverflow, tablistMask, scrollTabs, updateHiddenUnseen } = useTabOverflow({
    tablist: tablistRef,
    isVertical,
    hasUnseen,
    unseen: () => Object.keys(screenSizes.value).filter(hasUnseen)
});

const isPill = computed(() => props.inNavbar && !isVertical.value && !settingsStore.settings.theme?.startsWith('ld-'));
</script>

<template>
    <div
        v-show="!onboarding.active"
        class="flex min-w-0"
        :class="[isVertical ? 'flex-col h-full w-full' : 'items-stretch self-stretch', attrs.class]"
        @wheel="onWheelScroll"
    >
        <div
            class="relative flex min-w-0 min-h-0"
            :class="{ 'flex-col w-full shrink-0': isVertical }"
        >
            <div
                v-show="isVertical && macNative"
                :ref="setSidebarProjectHost"
                id="ld-sidebar-project"
                class="mb-2.5 px-2 py-1 min-h-7 flex items-center rounded-lg border border-base-content/10 bg-base-300/60"
            ></div>
            <div
                v-if="isVertical"
                class="ld-sidebar-heading px-2 pb-1.5 pt-0.5 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45 select-none"
            >
                Screens
            </div>
            <div
                class="relative flex min-w-0 min-h-0"
                :class="isVertical ? 'flex-col w-full' : 'items-stretch'"
            >
                <div
                    v-show="!onlyHome"
                    ref="tablistRef"
                    role="tablist"
                    data-ld-part="tabs"
                    class="flex no-scrollbar flex-nowrap min-w-0"
                    :class="[
                        isVertical
                            ? 'flex-col items-stretch overflow-y-auto w-full min-h-0 gap-0.5'
                            : 'items-stretch overflow-x-auto',
                        isPill && 'relative z-1'
                    ]"
                    :style="isVertical ? undefined : { maskImage: tablistMask }"
                    @scroll.passive="updateHiddenUnseen"
                >
                    <button
                        v-for="(screen, index) in screenStore.allVisible()"
                        :key="screen.screen_name"
                        v-show="!isScreenInSplit(screen.screen_name)"
                        type="button"
                        role="tab"
                        data-ld-part="tab"
                        :data-screen="screen.screen_name"
                        :aria-selected="screen.screen_name === screenStore.screen"
                        :tabindex="screen.screen_name === screenStore.screen ? 0 : -1"
                        class="ld-tab group flex items-center gap-1.5 shrink-0 px-2 whitespace-nowrap select-none cursor-default! text-[0.78rem] transition-colors"
                        :class="{
                            'is-active text-base-content font-medium': screen.screen_name === screenStore.screen,
                            'text-base-content/65 hover:text-base-content': screen.screen_name !== screenStore.screen,
                            'is-vertical h-7 w-full justify-between rounded-md hover:bg-base-content/6': isVertical,
                            'is-pill': isPill,
                            'is-dragging': draggingScreen === screen.screen_name
                        }"
                        :style="isPill ? { anchorName: `--ld-tab-${index}` } : undefined"
                        @click="onTabClick(screen.screen_name)"
                        @contextmenu="onTabContextMenu($event, screen.screen_name)"
                        @pointerdown="onTabPointerDown($event, screen.screen_name)"
                    >
                        <span
                            data-ld-part="tab-label-group"
                            class="inline-flex items-center gap-2 min-w-0"
                        >
                            <span
                                v-if="showIcons || isVertical"
                                class="relative grid size-4 shrink-0 place-items-center"
                            >
                                <component
                                    :is="screenIcon(screen.screen_name)"
                                    class="size-4 opacity-75 group-[.is-active]:opacity-100"
                                    :class="{ 'ld-tab-icon': !nativeSkin && isClosable(screen.screen_name) }"
                                />
                                <span
                                    v-if="hasUnseen(screen.screen_name)"
                                    class="absolute -top-0.5 -right-1 size-1.5 rounded-full bg-primary"
                                />
                                <span
                                    v-if="!nativeSkin && isClosable(screen.screen_name)"
                                    role="button"
                                    tabindex="-1"
                                    @click.stop="closeTab(screen.screen_name)"
                                    class="ld-tab-x absolute inset-0 grid place-items-center rounded-full text-base-content/45 hover:text-base-content hover:bg-base-content/10 cursor-pointer"
                                    :aria-label="`Close ${formattedScreenName(screen.screen_name)}`"
                                    :title="closeTitle(screen.screen_name)"
                                >
                                    <XMarkIcon class="size-3.5" />
                                </span>
                            </span>
                            <span
                                v-if="!showIcons && !isVertical && hasUnseen(screen.screen_name)"
                                class="size-1.5 shrink-0 rounded-full bg-primary"
                            />
                            <span
                                data-ld-part="tab-label"
                                class="leading-none truncate"
                            >
                                {{ formattedScreenName(screen.screen_name) }}
                            </span>
                            <span
                                v-if="hasUnseen(screen.screen_name)"
                                class="sr-only"
                                >, new items</span
                            >
                        </span>

                        <span
                            data-ld-part="tab-actions"
                            class="inline-flex items-center gap-1.5 shrink-0"
                        >
                            <span
                                v-if="screenCounts[screen.screen_name]"
                                data-ld-part="tab-count"
                                class="font-mono text-[0.68rem] font-medium tabular-nums leading-none"
                                :class="[
                                    isVertical ? 'px-1.5 py-0.5 rounded-full bg-base-content/8' : '',
                                    hasUnseen(screen.screen_name) ? 'text-primary' : 'text-base-content/55'
                                ]"
                            >
                                {{ screenCounts[screen.screen_name] }}
                            </span>

                            <span
                                v-if="!nativeSkin && !showIcons && !isVertical && isClosable(screen.screen_name)"
                                role="button"
                                tabindex="-1"
                                @click.stop="closeTab(screen.screen_name)"
                                class="ld-tab-x grid place-items-center size-4 rounded-full text-base-content/45 hover:text-base-content hover:bg-base-content/10 cursor-pointer"
                                :aria-label="`Close ${formattedScreenName(screen.screen_name)}`"
                                :title="closeTitle(screen.screen_name)"
                            >
                                <XMarkIcon class="size-3" />
                            </span>
                        </span>
                    </button>
                </div>

                <button
                    v-for="side in ['left', 'right'] as const"
                    :key="side"
                    type="button"
                    class="ld-tab-scroll absolute inset-y-0 z-10 grid w-6 place-items-center text-base-content/60 hover:text-base-content cursor-pointer transition-opacity duration-200"
                    :class="[
                        side === 'left' ? 'left-0' : 'right-0',
                        !isVertical && tabOverflow[side] ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    ]"
                    :tabindex="!isVertical && tabOverflow[side] ? 0 : -1"
                    :title="
                        hiddenUnseen[side]
                            ? `${formattedScreenName(hiddenUnseen[side] ?? '')} has new items`
                            : side === 'left'
                              ? 'More tabs on the left'
                              : 'More tabs on the right'
                    "
                    :aria-label="
                        hiddenUnseen[side]
                            ? `Show ${formattedScreenName(hiddenUnseen[side] ?? '')}, new items`
                            : `Scroll tabs ${side}`
                    "
                    @click="scrollTabs(side)"
                >
                    <span class="relative">
                        <component
                            :is="side === 'left' ? ChevronLeftIcon : ChevronRightIcon"
                            class="size-4"
                        />
                        <span
                            v-if="hiddenUnseen[side]"
                            class="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary"
                        />
                    </span>
                </button>
            </div>

            <Teleport
                defer
                to="#ld-mac-add-tab"
                :disabled="!macNative || !onlyHome || !inNavbar"
            >
                <button
                    v-if="
                        nativeSkin &&
                        !isVertical &&
                        !isTerminal &&
                        !onboarding.active &&
                        (viewItems.length > 0 ||
                            availableEnvironments.length > 0 ||
                            currentProjectStore.projectInfo?.path)
                    "
                    type="button"
                    class="ld-tab-add shrink-0 inline-flex items-center gap-1 cursor-pointer select-none"
                    aria-label="Add Tab"
                    title="Add / Toggle Tab"
                    aria-haspopup="menu"
                    data-add-env-button
                    @click="toggleEnvironmentDropdown"
                >
                    <PlusIcon class="size-3.5" />
                    <span v-if="!onlyHome">Tab</span>
                </button>
            </Teleport>

            <button
                v-if="
                    isVertical &&
                    (availableEnvironments.length > 0 || (nativeSkin && currentProjectStore.projectInfo?.path))
                "
                type="button"
                class="mt-1 w-full h-7 px-2 rounded-md flex items-center gap-2 text-[0.78rem] text-base-content/60 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors select-none"
                aria-label="Views"
                aria-haspopup="menu"
                data-add-env-button
                @click="toggleEnvironmentDropdown"
            >
                <Squares2X2Icon class="size-3.5 shrink-0 opacity-75" />
                <span>Views</span>
            </button>
        </div>

        <SidebarStatus
            v-if="isVertical"
            :lens-on="lensOn"
            @toggle-lens="toggleLens"
        />

        <Teleport
            v-if="!isVertical && !nativeSkin"
            :key="isTerminal ? 'terminal' : 'navbar'"
            defer
            :to="isTerminal ? '#terminal-navbar-actions' : '#navbar-actions'"
            :disabled="!inNavbar"
        >
            <div
                v-if="availableEnvironments.length > 0 || (isTerminal && currentProjectStore.projectInfo?.path)"
                class="flex items-center shrink-0"
            >
                <button
                    type="button"
                    @click="toggleEnvironmentDropdown"
                    class="grid place-items-center size-7 rounded-md cursor-pointer transition-colors hover:bg-base-content/10 hover:text-base-content"
                    :class="showEnvironmentDropdown ? 'text-primary bg-base-content/10' : 'text-base-content/60'"
                    aria-label="Views"
                    title="Views · show one and turn its observer on"
                    aria-haspopup="menu"
                    data-add-env-button
                >
                    <Squares2X2Icon class="size-4" />
                </button>
            </div>
        </Teleport>

        <Teleport
            defer
            to="#context-menu-portal"
        >
            <EnvironmentDropdown
                :environments="availableEnvironments"
                :visible="showEnvironmentDropdown"
                @environment-selected="onEnvironmentSelected"
                @close="showEnvironmentDropdown = false"
            />
        </Teleport>

        <Teleport
            defer
            to="#context-menu-portal"
        >
            <div
                v-if="contextMenu.visible"
                class="screen-context-menu fixed z-99999 bg-base-200 shadow-lg border border-base-content/10 rounded-xl p-1 min-w-40"
                :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
            >
                <ul class="menu menu-compact p-0 text-xs">
                    <li
                        v-for="action in tabActions(contextMenu.screenName).flat()"
                        :key="action.id"
                    >
                        <a
                            class="flex items-center gap-2 px-3 py-2 rounded-lg"
                            :class="{ 'text-error': action.id === 'close' }"
                            @click="
                                action.run();
                                closeContextMenu();
                            "
                        >
                            {{ action.label }}
                        </a>
                    </li>
                </ul>
            </div>
        </Teleport>

        <Teleport
            v-if="isPill"
            defer
            to="[data-ld-part='window']"
        >
            <div
                v-for="(screen, index) in screenStore.allVisible()"
                :key="screen.screen_name"
                aria-hidden="true"
                class="ld-tab-beam"
                :class="{ 'is-lit': screen.screen_name === screenStore.screen && !onlyHome && !pageOpen() }"
                :style="{ positionAnchor: `--ld-tab-${index}` }"
            ></div>
        </Teleport>
    </div>
</template>

<style scoped>
@reference "./../../styles.css";

.ld-tab:not(.is-vertical, .is-pill).is-active {
    box-shadow: inset 0 -2px 0 var(--ld-accent, var(--color-primary));
}

.ld-tab.is-vertical.is-active {
    box-shadow: inset 2px 0 0 var(--ld-accent, var(--color-primary));
    @apply bg-base-content/5;
}

.ld-tab .ld-tab-x {
    opacity: 0;
    pointer-events: none;
}

.ld-tab.is-active:is(:hover, :focus-visible, :has(:focus-visible)) .ld-tab-x {
    opacity: 1;
    pointer-events: auto;
    transition: pointer-events 0s 350ms allow-discrete;
}

.ld-tab.is-active:is(:hover, :focus-visible, :has(:focus-visible)) .ld-tab-icon {
    opacity: 0;
}

.ld-tab {
    -webkit-app-region: no-drag;
}

.ld-tab.is-dragging {
    opacity: 0.75;
    background-color: color-mix(in oklab, var(--ld-accent, var(--color-primary)) 16%, transparent) !important;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ld-accent, var(--color-primary)) 55%, transparent) !important;
    cursor: grabbing !important;
}

.no-scrollbar::-webkit-scrollbar {
    display: none;
}

.no-scrollbar {
    -ms-overflow-style: none; /* IE and Edge */
    scrollbar-width: none; /* Firefox */
}
</style>
