<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, useAttrs, watch } from 'vue';

defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
import { useScreenStore } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useSettingsStore } from '@ui/stores/settings';
import EnvironmentDropdown from './EnvironmentDropdown.vue';
import type { Environment } from '../../../main/storage';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, Squares2X2Icon, XMarkIcon } from '@heroicons/vue/20/solid';
import { Cog6ToothIcon } from '@heroicons/vue/24/outline';
import { screenIcon } from './screen-icons';
import { isSpecialEnvironment, SPECIAL_ENVIRONMENTS_LIST } from '@/constants';
import { useSSHStore } from '@/store/ssh';
import { matchesScreenSearch } from '@ui/utils/searchMatchers';
import { useScreenLists } from '@/composables/useScreenLists';
import { useMacNative } from '@/composables/useMacNative';
import { useNativeSkin, useWindowsNative } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { appPlatform } from '../../../shared/platform';
import { openSettings } from '@/composables/usePages';
import { sidebarProjectHost } from '@/composables/useSidebarState';
import { useOnboardingStore } from '@/store/onboarding';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useCurrentProject } from '@ui/stores/current-project';
import { useXDebug } from '@/store/xdebug';
import { isOn, lensEnabled, valueAt } from '../../../shared/laradumps-yaml';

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

const draggingScreen = ref<string | null>(null);
let suppressClick = false;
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

const onTabContextMenu = async (e: MouseEvent, screenName: string) => {
    const canClose = isClosable(screenName);
    const canOpenWindow = screensWithNewWindow.includes(screenName);
    if (!canClose && !canSplit.value && !canOpenWindow) return;
    e.preventDefault();

    if (nativeSkin.value) {
        const items: Array<{ id?: string; label?: string; separator?: boolean }> = [];
        if (canClose) {
            items.push({ id: 'close', label: 'Close Tab' });
        }
        if (canSplit.value) {
            if (items.length) items.push({ separator: true });
            items.push({ id: 'split:vertical', label: 'Split Right' });
            items.push({ id: 'split:horizontal', label: 'Split Bottom' });
        }
        if (canOpenWindow) {
            if (items.length) items.push({ separator: true });
            items.push({ id: 'window', label: 'Open in New Window' });
        }
        const picked = await window.ipcRenderer.invoke('menu:popup', { items });
        if (picked === 'close') closeTab(screenName);
        else if (picked === 'split:vertical') emit('splitScreen', screenName, 'vertical');
        else if (picked === 'split:horizontal') emit('splitScreen', screenName, 'horizontal');
        else if (picked === 'window') emit('openScreenWindow', screenName);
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

const toggleXdebugAction = () => {
    window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: 'xdebug' }));
};

const onSplitScreen = (orientation: 'vertical' | 'horizontal') => {
    emit('splitScreen', contextMenu.value.screenName, orientation);
    closeContextMenu();
};

const onOpenScreenWindow = () => {
    emit('openScreenWindow', contextMenu.value.screenName);
    closeContextMenu();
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
    emit('toggleScreen', list[nextIndex].screen_name, true);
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
const winNative = useWindowsNative();
const savedStore = useSavedDumpsStore();
const MORE_ACTIONS = ['saved', 'clear-all'];
const currentProjectStore = useCurrentProject();
const xDebugStore = useXDebug();
const LENS_ITEM = '__lens';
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
const sshStore = useSSHStore();
const sshItems = () => [
    ...sshStore.connections.map((connection) => ({
        id: `ssh:listen:${connection.id}`,
        label: connection.name,
        checked: sshStore.listenId === connection.id
    })),
    ...(sshStore.connections.length
        ? [
              { separator: true },
              {
                  label: 'Edit Connection',
                  submenu: sshStore.connections.map((connection) => ({
                      id: `ssh:edit:${connection.id}`,
                      label: `${connection.name}…`
                  }))
              }
          ]
        : []),
    { id: 'ssh:add', label: 'Add Connection…' }
];
const environmentItems = () =>
    SPECIAL_ENVIRONMENTS_LIST.map((env) => ({
        id: `env:${env.value}`,
        label: env.label,
        checked: isOn(valueAt(props.yamlConfig, env.section)?.[env.value])
    }));
const toggleSpecialEnvironment = (value: string) => {
    const env = SPECIAL_ENVIRONMENTS_LIST.find((item) => item.value === value);
    const path = currentProjectStore.projectInfo?.path;
    if (!env || !path) return;
    window.ipcRenderer.send('storage.update-section', {
        path,
        section: env.section,
        values: { [env.value]: !isOn(valueAt(props.yamlConfig, env.section)?.[env.value]) }
    });
    window.ipcRenderer.send('storage.get-environments', path);
};
const lensOn = computed(() => lensEnabled(props.yamlConfig));
const toggleLens = () => {
    if (!currentProjectStore.projectInfo?.path) return;
    window.ipcRenderer.send('storage.update-section', {
        path: currentProjectStore.projectInfo.path,
        section: 'lens',
        values: { enabled: !lensOn.value }
    });
};
watch(
    [lensOn, () => Boolean(currentProjectStore.projectInfo?.path)],
    ([lens, hasProject]) => window.ipcRenderer.send('menu:state', { lens: hasProject ? lens : null }),
    { immediate: true }
);
const runMenuItem = (id: string) => {
    const [kind, action, value] = id.split(':');
    if (kind === 'ssh') {
        window.dispatchEvent(new CustomEvent('ld-ssh', { detail: { action, id: Number(value) || undefined } }));
        return true;
    }
    if (kind === 'env') {
        toggleSpecialEnvironment(action);
        return true;
    }
    return false;
};
const onMenuBarAction = (_event: unknown, id: string) => {
    if (id === 'lens') toggleLens();
    else if (typeof id === 'string') runMenuItem(id);
};
watch(
    () =>
        macNative.value
            ? { ssh: sshItems(), environments: currentProjectStore.projectInfo?.path ? environmentItems() : [] }
            : null,
    (items) => items && window.ipcRenderer.send('menu:state', JSON.parse(JSON.stringify(items))),
    { immediate: true, deep: true }
);
const openMoreMenu = async (event: Event) => {
    if (!nativeSkin.value) return;
    const { x, right, y } = (event as CustomEvent<{ x?: number; right?: number; y?: number }>).detail ?? {};
    const project = Boolean(currentProjectStore.projectInfo?.path);
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        x,
        right,
        y,
        items: [
            ...(project ? [{ label: 'Environments', submenu: environmentItems() }] : []),
            { id: 'saved', label: 'Saved Dumps', enabled: savedStore.count > 0 },
            { id: 'clear-all', label: 'Clear All Screens' },
            ...(macNative.value
                ? [{ separator: true }, { id: 'settings', label: 'Settings…', accelerator: 'Cmd+,' }]
                : [])
        ]
    });
    if (!picked) return;
    if (picked === 'settings') openSettings();
    else if (MORE_ACTIONS.includes(picked)) window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: picked }));
    else runMenuItem(picked);
};

const openConnectionsMenu = async (event: Event) => {
    const { x, right, y } = (event as CustomEvent<{ x?: number; right?: number; y?: number }>).detail ?? {};
    const project = Boolean(currentProjectStore.projectInfo?.path);
    const mcpLabel = settingsStore.settings.mcp_enabled
        ? `MCP Server (:${settingsStore.settings.mcp_port || 3002})`
        : 'MCP Server (Off)';
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        x,
        right,
        y,
        items: [
            { id: 'xdebug', label: 'Xdebug', checked: xDebugStore.active },
            { label: 'SSH', submenu: sshItems() },
            { separator: true },
            { id: '__mcp', label: mcpLabel, checked: Boolean(settingsStore.settings.mcp_enabled) },
            ...(project ? [{ id: LENS_ITEM, label: 'Lens', checked: lensOn.value }] : [])
        ]
    });
    if (!picked) return;
    if (picked === LENS_ITEM) toggleLens();
    else if (picked === '__mcp') openSettings('mcp');
    else if (picked === 'xdebug') window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: 'xdebug' }));
    else runMenuItem(picked);
};

onMounted(() => {
    window.addEventListener('ld-open-commands', openMoreMenu);
    window.addEventListener('ld-open-connections', openConnectionsMenu);
    window.addEventListener('ld-toggle-lens', toggleLens);
    window.ipcRenderer.on('menu:action', onMenuBarAction);
});
onUnmounted(() => {
    window.removeEventListener('ld-open-commands', openMoreMenu);
    window.removeEventListener('ld-open-connections', openConnectionsMenu);
    window.removeEventListener('ld-toggle-lens', toggleLens);
    window.ipcRenderer.removeListener('menu:action', onMenuBarAction);
});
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

let cleanupDrag: (() => void) | null = null;

const liveReorder = (clientX: number, clientY: number, sourceName: string) => {
    const list = tablistRef.value;
    if (!list) return;

    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"][data-screen]')).filter(
        (el) => el.offsetParent !== null
    );
    const currentIndex = tabs.findIndex((el) => el.dataset.screen === sourceName);
    if (currentIndex === -1) return;

    const coord = isVertical.value ? clientY : clientX;

    // Check tabs to the left/above (moving earlier)
    for (let i = 0; i < currentIndex; i++) {
        const rect = tabs[i].getBoundingClientRect();
        const mid = isVertical.value ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        if (coord < mid) {
            screenStore.reorder(sourceName, tabs[i].dataset.screen!, 'before');
            return;
        }
    }

    // Check tabs to the right/below (moving later)
    for (let i = tabs.length - 1; i > currentIndex; i--) {
        const rect = tabs[i].getBoundingClientRect();
        const mid = isVertical.value ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        if (coord > mid) {
            screenStore.reorder(sourceName, tabs[i].dataset.screen!, 'after');
            return;
        }
    }
};

const resolveSplitZone = (clientX: number, clientY: number): 'right' | 'bottom' | null => {
    const mainEl = document.querySelector<HTMLElement>('[data-ld-part="window"] main');
    if (!mainEl) return null;

    const rect = mainEl.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
    }

    const relX = (clientX - rect.left) / Math.max(rect.width, 1);
    const relY = (clientY - rect.top) / Math.max(rect.height, 1);

    return relY > 0.6 && relX < 0.65 ? 'bottom' : 'right';
};

const isOutsideTabBar = (clientX: number, clientY: number): boolean => {
    const list = tablistRef.value;
    if (!list) return false;
    const rect = list.getBoundingClientRect();
    const pad = 28;
    return isVertical.value
        ? clientX > rect.right + pad || clientX < rect.left - pad
        : clientY > rect.bottom + pad || clientY < rect.top - pad;
};

const onTabPointerDown = (event: PointerEvent, screenName: string) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest('.ld-tab-x')) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const initialOrder = screenStore.screens.map((s) => s.screen_name);
    let active = false;

    const finish = (commit: boolean) => {
        const splitZone = splitPanesStore.dragPreview?.zone ?? null;
        splitPanesStore.dragPreview = null;
        draggingScreen.value = null;
        cleanupDrag?.();
        cleanupDrag = null;

        if (!active) return;

        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        suppressClick = true;
        setTimeout(() => {
            suppressClick = false;
        }, 0);

        if (commit && splitZone) {
            screenStore.setOrder(initialOrder);
            emit('splitScreen', screenName, splitZone === 'right' ? 'vertical' : 'horizontal');
            return;
        }

        if (commit) {
            const newOrder = screenStore.screens.map((s) => s.screen_name);
            const changed = newOrder.some((name, idx) => name !== initialOrder[idx]);
            const projectPath = currentProjectStore.projectInfo?.path;
            if (changed && projectPath) {
                window.ipcRenderer.send('storage.set-environments-order', {
                    path: projectPath,
                    order: newOrder
                });
            }
        } else {
            screenStore.setOrder(initialOrder);
        }
    };

    const onMove = (e: PointerEvent) => {
        if (!active) {
            if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
            active = true;
            draggingScreen.value = screenName;
            document.body.style.userSelect = 'none';
            document.body.style.cursor = 'grabbing';
        }

        if (canSplit.value && isOutsideTabBar(e.clientX, e.clientY)) {
            splitPanesStore.dragPreview = {
                screenName,
                label: formattedScreenName(screenName),
                zone: resolveSplitZone(e.clientX, e.clientY),
                x: e.clientX,
                y: e.clientY
            };
            return;
        }

        splitPanesStore.dragPreview = null;
        liveReorder(e.clientX, e.clientY, screenName);
    };

    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') finish(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeyDown);

    cleanupDrag = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKeyDown);
    };
};

const onTabClick = (screenName: string) => {
    if (suppressClick) return;
    emit('toggleScreen', screenName, true);
};

onUnmounted(() => {
    cleanupDrag?.();
});

window.ipcRenderer.on('screen-window:xdebug-closed', (event, args) => {
    screenStore.remove('xdebug_inspector');
});

window.ipcRenderer.on('screen-window:closed', (event, args) => {
    screenStore.toggleVisible(args.screen);

    setTimeout(() => {
        emit('toggleScreen', screen === 'home' ? screenStore.getNext('home').screen_name : 'home');
    }, 200);
});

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

const hiddenUnseen = ref<{ left: string | null; right: string | null }>({ left: null, right: null });
const tabOverflow = ref({ left: false, right: false });

const updateHiddenUnseen = () => {
    const list = tablistRef.value;
    const hidden: { left: string | null; right: string | null } = { left: null, right: null };

    if (list && !isVertical.value) {
        const box = list.getBoundingClientRect();

        for (const tab of list.querySelectorAll<HTMLElement>('[data-screen]')) {
            const name = tab.dataset.screen!;
            if (!hasUnseen(name)) continue;

            const rect = tab.getBoundingClientRect();
            const middle = rect.left + rect.width / 2;

            if (middle < box.left) hidden.left = name;
            else if (middle > box.right - 12 && !hidden.right) hidden.right = name;
        }
    }

    hiddenUnseen.value = hidden;
    tabOverflow.value =
        list && !isVertical.value
            ? {
                  left: list.scrollLeft > 1,
                  right: list.scrollLeft + list.clientWidth < list.scrollWidth - 1
              }
            : { left: false, right: false };
};

const scrollTabs = (side: 'left' | 'right') => {
    if (hiddenUnseen.value[side]) return revealTab(hiddenUnseen.value[side]);
    const list = tablistRef.value;
    list?.scrollBy({ left: (side === 'left' ? -1 : 1) * list.clientWidth * 0.75, behavior: 'smooth' });
};

let tablistResize: ResizeObserver | null = null;
onMounted(() => {
    tablistResize = new ResizeObserver(() => updateHiddenUnseen());
    if (tablistRef.value) tablistResize.observe(tablistRef.value);
});
onUnmounted(() => tablistResize?.disconnect());

const tablistMask = computed(() => {
    const left = tabOverflow.value.left ? 'transparent 18px, #000 48px' : '#000 0px';
    const right = tabOverflow.value.right ? '#000 calc(100% - 48px), transparent calc(100% - 18px)' : '#000 100%';

    return `linear-gradient(to right, ${left}, ${right})`;
});

const revealTab = (name: string | null) =>
    name &&
    tablistRef.value
        ?.querySelector<HTMLElement>(`[data-screen="${CSS.escape(name)}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });

watch(
    [
        () => Object.keys(screenSizes.value).filter(hasUnseen).join(),
        () =>
            screenStore
                .allVisible()
                .map((screen) => screen.screen_name)
                .join(),
        isVertical
    ],
    () => nextTick(updateHiddenUnseen)
);

onMounted(() => window.addEventListener('resize', updateHiddenUnseen));
onUnmounted(() => window.removeEventListener('resize', updateHiddenUnseen));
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
                    :class="
                        isVertical
                            ? 'flex-col items-stretch overflow-y-auto w-full min-h-0 gap-0.5'
                            : 'items-stretch overflow-x-auto'
                    "
                    :style="isVertical ? undefined : { maskImage: tablistMask }"
                    @scroll.passive="updateHiddenUnseen"
                >
                    <button
                        v-for="screen in screenStore.allVisible()"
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
                            'is-dragging': draggingScreen === screen.screen_name
                        }"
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

        <div
            v-if="isVertical"
            class="mt-3 pt-3 border-t border-base-content/8 space-y-0.5 text-[0.78rem] select-none"
        >
            <div
                class="ld-sidebar-heading px-2 pb-1 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45"
            >
                Environments
            </div>
            <button
                type="button"
                class="w-full h-7 px-2 rounded-md flex items-center justify-between text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
                @click="toggleXdebugAction"
            >
                <span>Xdebug</span>
                <span
                    class="ld-sidebar-value font-mono text-ld-2xs"
                    :class="xDebugStore.active ? 'text-success font-medium' : 'text-base-content/45'"
                    >{{ xDebugStore.active ? 'on' : 'off' }}</span
                >
            </button>
            <button
                type="button"
                class="w-full h-7 px-2 rounded-md flex items-center justify-between text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
                @click="openSettings()"
            >
                <span>MCP Server</span>
                <span
                    class="ld-sidebar-value font-mono text-ld-2xs"
                    :class="settingsStore.settings.mcp_enabled ? 'text-success font-medium' : 'text-base-content/45'"
                    >{{
                        settingsStore.settings.mcp_enabled ? `:${settingsStore.settings.mcp_port || 3002}` : 'off'
                    }}</span
                >
            </button>
            <button
                v-if="currentProjectStore.projectInfo?.path"
                type="button"
                class="w-full h-7 px-2 rounded-md flex items-center justify-between text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
                @click="toggleLens"
            >
                <span>Lens</span>
                <span
                    class="ld-sidebar-value font-mono text-ld-2xs"
                    :class="lensOn ? 'text-success font-medium' : 'text-base-content/45'"
                    >{{ lensOn ? 'on' : 'off' }}</span
                >
            </button>
        </div>

        <div
            v-if="isVertical"
            class="mt-auto pt-2 border-t border-base-content/10 flex items-center justify-end gap-1 text-[0.78rem] select-none"
        >
            <button
                type="button"
                class="grid place-items-center size-7 rounded-md text-base-content/65 hover:text-base-content hover:bg-base-content/6 cursor-pointer transition-colors"
                title="Settings"
                aria-label="Settings"
                @click="openSettings()"
            >
                <Cog6ToothIcon class="size-4" />
            </button>
        </div>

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
                    <li v-if="isClosable(contextMenu.screenName)">
                        <a
                            @click="
                                closeTab(contextMenu.screenName);
                                closeContextMenu();
                            "
                            class="flex items-center gap-2 px-3 py-2 rounded-lg text-error"
                        >
                            Close Tab
                        </a>
                    </li>
                    <li v-if="canSplit">
                        <a
                            @click="onSplitScreen('vertical')"
                            class="flex items-center gap-2 px-3 py-2 rounded-lg"
                        >
                            Split Right
                        </a>
                    </li>
                    <li v-if="canSplit">
                        <a
                            @click="onSplitScreen('horizontal')"
                            class="flex items-center gap-2 px-3 py-2 rounded-lg"
                        >
                            Split Bottom
                        </a>
                    </li>
                    <li v-if="screensWithNewWindow.includes(contextMenu.screenName)">
                        <a
                            @click="onOpenScreenWindow"
                            class="flex items-center gap-2 px-3 py-2 rounded-lg"
                        >
                            Open in New Window
                        </a>
                    </li>
                </ul>
            </div>
        </Teleport>
    </div>
</template>

<style scoped>
@reference "./../../styles.css";

.ld-tab:not(.is-vertical).is-active {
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
