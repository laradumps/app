<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, provide, ref, watch } from 'vue';
import { XMarkIcon } from '@heroicons/vue/20/solid';
import ClearAll from '@/components/common/ClearAll.vue';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';
import NavBarSSH from '@/components/navbar/NavBarSSH.vue';
import NavBarSettings from '@/components/navbar/NavBarSettings.vue';
import NavBarAlwaysOnTop from '@/components/navbar/NavBarAlwaysOnTop.vue';
import NavBarSavedDumps from '@/components/navbar/NavBarSavedDumps.vue';
import NavBarEnvironments from '@/components/navbar/NavBarEnvironments.vue';
import NavBarMCP from '@/components/navbar/NavBarMCP.vue';
import NavBarProjectSwitcher from '@/components/navbar/NavBarProjectSwitcher.vue';
import NavBarXdebug from '@/components/navbar/NavBarXdebug.vue';
import SpotlightPalette from '@/components/navbar/SpotlightPalette.vue';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { usePausePayloadStore } from '@/store/pauses';
import { useSettingsStore } from '@ui/stores/settings';
import { appPlatform } from '../../../shared/platform';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useMacNative } from '@/composables/useMacNative';
import { useWindowsNative } from '@ui/composables/useWindowsNative';
import SshChip from '@/components/navbar/SshChip.vue';
import { openSettings } from '@/composables/usePages';
import { useThemeMenu } from '@/composables/useThemeMenu';
import { useXDebug } from '@/store/xdebug';
import { useTerminalCli, type TerminalSuggestion } from '@/composables/useTerminalCli';
import { useUpdater } from '@/composables/useUpdater';

const menuView = ref('root');
provide('menuView', menuView);

const { hasPendingUpdate, status: updateStatus, toastDismissed } = useUpdater();

const globalSearch = useGlobalSearchStore();
const pauseStore = usePausePayloadStore();
const settingsStore = useSettingsStore();
const xDebugStore = useXDebug();
const { layout, isTerminal, selectedTheme } = useThemeLayout();
const macNative = useMacNative();
const winNative = useWindowsNative();
const nativeSearch = computed(() => macNative.value || winNative.value);
const isNativeStatusBar = computed(
    () =>
        nativeSearch.value && !isTerminal.value && layout.value.tabs !== 'taskbar' && layout.value.statusbar !== 'keys'
);
const activeThemeLabel = computed(() => {
    if (selectedTheme.value?.name) return selectedTheme.value.name;
    const key = settingsStore.settings.theme;
    return (settingsStore.themes as Record<string, string>)[key] ?? key;
});
const { openThemePopup } = useThemeMenu();
const terminalCli = useTerminalCli();

const rootRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const suggestionsRef = ref<HTMLElement | null>(null);
const menuRef = ref<HTMLElement | null>(null);
const menuOpen = ref(false);
const searchExpanded = ref(false);
const spotlightOpen = ref(false);
const query = ref(globalSearch.search);

const suggestions = computed(() => terminalCli.getSuggestionsFor(query.value));
const selectedSuggestionIndex = ref(0);
const suggestionsOpen = ref(false);
// Set while ↑/↓ walk the history, like a shell; typing ends it.
const browsingHistory = ref(false);

const placeholderText = computed(() => {
    if (nativeSearch.value) return 'Search';
    return isTerminal.value ? 'type / for commands (/help) or filter...' : 'filter all views';
});

const searchHost = computed(() =>
    layout.value.tabs === 'taskbar'
        ? '#ld-taskbar-filter'
        : macNative.value
          ? '#ld-mac-search'
          : winNative.value
            ? '#ld-win-search'
            : null
);

const shortcut = computed(
    () =>
        settingsStore.settings.shortcuts?.global_search?.originalValue ?? (appPlatform === 'darwin' ? '⌘+K' : 'Ctrl+K')
);

let debounce: ReturnType<typeof setTimeout> | undefined;

watch(suggestions, () => {
    selectedSuggestionIndex.value = 0;
});

watch(query, (value) => {
    clearTimeout(debounce);
    if (value.startsWith('/')) {
        suggestionsOpen.value = !browsingHistory.value;
        return;
    }
    suggestionsOpen.value = false;
    debounce = setTimeout(() => (globalSearch.search = value), 150);
});

watch(
    () => globalSearch.search,
    (value) => {
        if (value !== query.value) query.value = value;
    }
);

let lastSpotlightToggle = 0;
const toggleSpotlight = (force?: boolean) => {
    const now = Date.now();
    if (force === undefined && now - lastSpotlightToggle < 80) return;
    lastSpotlightToggle = now;
    spotlightOpen.value = force ?? !spotlightOpen.value;
};
const focusSearch = async (prefix = '') => {
    searchExpanded.value = true;
    if (prefix && !query.value) query.value = prefix;
    await nextTick();
    inputRef.value?.focus();
};
const openMenu = async (view = 'root') => {
    if (nativeSearch.value && view === 'root') {
        toggleSpotlight();
        return;
    }
    menuOpen.value = true;
    menuView.value = view;
    await nextTick();
    if (view === 'root') inputRef.value?.focus();
};
const applySpotlightFilter = (value: string) => {
    query.value = value;
    globalSearch.search = value;
    searchExpanded.value = true;
};
const onInputBlur = () => {
    if (!query.value && !suggestionsOpen.value) {
        searchExpanded.value = false;
    }
};
const clearInlineSearch = () => {
    query.value = '';
    globalSearch.search = '';
    searchExpanded.value = false;
    inputRef.value?.blur();
};
const onMenuAction = (_event: unknown, name: string) => {
    if (name === 'pause') pauseStore.toggle();
    else if (name === 'find') focusSearch();
    else if (name === 'saved') window.dispatchEvent(new Event('ld-open-saved'));
    else if ((name === 'environments' || name === 'ssh') && !macNative.value) openMenu(name);
    else if (name === 'clear-all') window.dispatchEvent(new Event('ld-clear-all'));
    else if (name === 'always-on-top') window.dispatchEvent(new Event('ld-toggle-always-on-top'));
};
const onWindowMenuAction = (event: Event) => onMenuAction(null, (event as CustomEvent<string>).detail);
watch(
    () => pauseStore.is_paused,
    (paused) => window.ipcRenderer.send('menu:state', { paused }),
    { immediate: true }
);
const onLayoutSearch = () => openMenu();
const onWinKeys = (event: KeyboardEvent) => {
    if (!winNative.value || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.defaultPrevented || (event.target as HTMLElement | null)?.closest('dialog')) return;
    const key = event.key.toLowerCase();
    if (key === 'f' || key === 'e') focusSearch();
    else if (key === 'p') pauseStore.toggle();
    else if (key === ',') openSettings();
    else return;
    event.preventDefault();
};
const onGlobalSearch = () => openMenu();
const onSpotlightShortcut = (event: KeyboardEvent) => {
    if (!nativeSearch.value || event.altKey || event.shiftKey) return;
    const mod = appPlatform === 'darwin' ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    toggleSpotlight();
};
const onClearAll = () => window.dispatchEvent(new Event('ld-clear-all'));
const onKeysShortcut = (event: KeyboardEvent) => {
    if (layout.value.statusbar !== 'keys' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
    if (target?.closest('dialog') || xDebugStore.current?.project_path) return;

    if (event.key === 'F2') {
        event.preventDefault();
        pauseStore.toggle();
    } else if (event.key === 'F3') {
        event.preventDefault();
        inputRef.value?.focus();
    } else if (event.key === 'F8') {
        event.preventDefault();
        window.dispatchEvent(new Event('ld-clear-all'));
    }
};

const scrollActiveSuggestionIntoView = () => {
    nextTick(() => {
        const active = suggestionsRef.value?.querySelector('[data-active="true"]') as HTMLElement | null;
        if (active) {
            active.scrollIntoView({ block: 'nearest' });
        }
    });
};

const applySuggestion = (suggestion: TerminalSuggestion) => {
    if (!suggestion) return;
    const cleanCmd = suggestion.value.replace(/^\//, '').split(' ')[0];
    const cmd = terminalCli.findCommand(cleanCmd);
    const needsArg = cmd?.getSuggestions && !suggestion.value.includes(' ');
    query.value = needsArg ? `${suggestion.value} ` : suggestion.value;
    suggestionsOpen.value = true;
    nextTick(() => inputRef.value?.focus());
};

// /help lists the commands in place, like a shell prints them, instead of a toast that fades.
const showsHelp = (line: string) =>
    terminalCli.findCommand(line.trim().replace(/^\//, '').split(/\s+/)[0])?.name === 'help';

const onSuggestionClick = async (suggestion: TerminalSuggestion) => {
    applySuggestion(suggestion);
    if (showsHelp(query.value)) {
        query.value = '/';
        return;
    }
    const parts = query.value.trim().replace(/^\//, '').split(/\s+/);
    const cmd = terminalCli.findCommand(parts[0]);
    if (cmd && (!cmd.getSuggestions || parts.length > 1)) {
        await terminalCli.runCommand(query.value);
        query.value = '';
        suggestionsOpen.value = false;
    }
};

const onInputKeydown = async (event: KeyboardEvent) => {
    if (isTerminal.value) {
        const arrow = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : null;
        if (arrow && (browsingHistory.value || query.value === '')) {
            event.preventDefault();
            const line = terminalCli.navigateHistory(arrow);
            if (line !== null) {
                browsingHistory.value = true;
                query.value = line;
            }
            return;
        }
        if (event.ctrlKey && event.key === 'l') {
            event.preventDefault();
            onClearAll();
            return;
        }
        // Ctrl+C with nothing selected drops the line, as in a shell; with a selection it still copies.
        const input = event.target as HTMLInputElement;
        if (event.ctrlKey && event.key === 'c' && input.selectionStart === input.selectionEnd) {
            event.preventDefault();
            query.value = '';
            suggestionsOpen.value = false;
            return;
        }
    }

    if (!query.value.startsWith('/')) return;

    if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (suggestions.value.length > 0) {
            selectedSuggestionIndex.value = (selectedSuggestionIndex.value + 1) % suggestions.value.length;
            scrollActiveSuggestionIntoView();
        } else {
            const next = terminalCli.navigateHistory('down');
            if (next !== null) query.value = next;
        }
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (suggestions.value.length > 0) {
            selectedSuggestionIndex.value =
                (selectedSuggestionIndex.value - 1 + suggestions.value.length) % suggestions.value.length;
            scrollActiveSuggestionIntoView();
        } else {
            const prev = terminalCli.navigateHistory('up');
            if (prev) query.value = prev;
        }
    } else if (event.key === 'Tab') {
        event.preventDefault();
        if (suggestions.value.length > 0) {
            applySuggestion(suggestions.value[selectedSuggestionIndex.value]);
        }
    } else if (event.key === 'Enter') {
        event.preventDefault();
        const trimmed = query.value.trim();
        if (
            suggestionsOpen.value &&
            suggestions.value.length > 0 &&
            suggestions.value[selectedSuggestionIndex.value] &&
            !trimmed.includes(' ') &&
            suggestions.value[selectedSuggestionIndex.value].value !== trimmed
        ) {
            applySuggestion(suggestions.value[selectedSuggestionIndex.value]);
            return;
        }

        browsingHistory.value = false;
        if (showsHelp(trimmed)) {
            query.value = '/';
            return;
        }

        const success = await terminalCli.runCommand(query.value);
        if (success) {
            query.value = '';
            suggestionsOpen.value = false;
        }
    } else if (event.key === 'Escape') {
        event.preventDefault();
        if (suggestionsOpen.value) {
            suggestionsOpen.value = false;
        } else {
            query.value = '';
            inputRef.value?.blur();
        }
    }
};

const onEscape = () => {
    if (suggestionsOpen.value) suggestionsOpen.value = false;
    else if (menuOpen.value) menuOpen.value = false;
    else if (query.value) query.value = '';
    else {
        searchExpanded.value = false;
        inputRef.value?.blur();
    }
};

const onMenuClick = (e: MouseEvent) => {
    if (!(e.target as HTMLElement).closest('[data-keep-open]')) menuOpen.value = false;
};

const onMenuEscape = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('dialog')) return;
    if (menuView.value !== 'root') {
        menuView.value = 'root';
        return;
    }
    menuOpen.value = false;
    inputRef.value?.focus();
};

watch(menuOpen, (open) => {
    if (!open) menuView.value = 'root';
});

watch(menuView, async (view, previous) => {
    if (view !== 'root') return;
    if (macNative.value) {
        menuOpen.value = false;
        return;
    }
    await nextTick();
    menuRef.value?.querySelector<HTMLElement>(`[data-opens="${previous}"]`)?.focus();
});

const onDocumentClick = (e: MouseEvent) => {
    if (!rootRef.value || !e.composedPath().includes(rootRef.value)) {
        menuOpen.value = false;
        suggestionsOpen.value = false;
    }
};

onMounted(() => {
    document.addEventListener('click', onDocumentClick);
    window.addEventListener('ld-open-search', onLayoutSearch);
    window.addEventListener('keydown', onKeysShortcut);
    window.addEventListener('keydown', onWinKeys);
    window.addEventListener('keydown', onSpotlightShortcut);
    window.ipcRenderer.on('app:local-shortcut-execute::global_search', onGlobalSearch);
    window.ipcRenderer.on('menu:action', onMenuAction);
    window.addEventListener('ld-menu-action', onWindowMenuAction);
});

onUnmounted(() => {
    clearTimeout(debounce);
    document.removeEventListener('click', onDocumentClick);
    window.removeEventListener('ld-open-search', onLayoutSearch);
    window.removeEventListener('keydown', onKeysShortcut);
    window.removeEventListener('keydown', onWinKeys);
    window.removeEventListener('keydown', onSpotlightShortcut);
    window.ipcRenderer.removeListener('app:local-shortcut-execute::global_search', onGlobalSearch);
    window.ipcRenderer.removeListener('menu:action', onMenuAction);
    window.removeEventListener('ld-menu-action', onWindowMenuAction);
});
</script>

<template>
    <footer
        ref="rootRef"
        data-ld-part="statusbar"
        :data-ld-layout="layout.statusbar"
        :data-ld-native-bar="isNativeStatusBar || undefined"
        class="relative flex items-center gap-2 px-4 shrink-0 border-t border-base-content/10 text-base-content select-none"
        :class="
            isNativeStatusBar
                ? macNative
                    ? 'ld-mac-statusbar h-7 text-ld-xs'
                    : 'ld-win-statusbar h-7 text-ld-xs'
                : macNative
                  ? 'ld-mac-statusbar'
                  : winNative
                    ? 'ld-win-statusbar h-8 text-xs'
                    : 'h-9 text-xs'
        "
    >
        <template v-if="isNativeStatusBar">
            <button
                type="button"
                data-ld-part="live-state"
                :aria-pressed="pauseStore.is_paused"
                :title="
                    pauseStore.is_paused
                        ? $t('status_line.paused_hint')
                        : $t('status_line.live_hint', { address: settingsStore.serverAddress })
                "
                class="inline-flex items-center gap-1.5 px-1.5 h-5 -ml-1.5 rounded text-ld-xs transition-colors cursor-pointer"
                :class="
                    pauseStore.is_paused
                        ? 'text-warning hover:bg-warning/10'
                        : 'text-base-content/65 hover:bg-base-content/8 hover:text-base-content'
                "
                @click="pauseStore.toggle()"
            >
                <span
                    aria-hidden="true"
                    class="size-1.5 rounded-full shrink-0"
                    :class="pauseStore.is_paused ? 'bg-warning' : 'bg-success'"
                ></span>
                <span>{{ pauseStore.is_paused ? 'Off' : 'On' }}</span>
            </button>

            <button
                type="button"
                class="inline-flex items-center px-1.5 h-5 rounded text-ld-xs text-base-content/50 hover:bg-base-content/8 hover:text-base-content transition-colors cursor-pointer"
                title="Change theme"
                aria-haspopup="menu"
                @click="openThemePopup"
            >
                {{ activeThemeLabel }}
            </button>

            <div
                class="contents"
                @click="menuOpen = false"
            >
                <SshChip v-if="winNative" />
            </div>

            <div class="ml-auto flex items-center gap-3 text-ld-xs text-base-content/40">
                <button
                    v-if="hasPendingUpdate && toastDismissed"
                    type="button"
                    class="inline-flex items-center px-1.5 h-5 rounded text-[0.625rem] font-medium bg-warning/15 text-warning hover:bg-warning/25 transition-colors cursor-pointer shrink-0 [-webkit-app-region:no-drag]"
                    @click.stop="openSettings('updates')"
                >
                    {{
                        updateStatus === 'ready'
                            ? $t('app_update_info.status_pill_ready')
                            : $t('app_update_info.status_pill_available')
                    }}
                </button>
                <button
                    type="button"
                    class="hover:text-base-content/80 transition-colors cursor-pointer"
                    @click="toggleSpotlight(true)"
                >
                    {{ macNative ? '⌘K' : 'Ctrl+K' }} Search
                </button>
                <button
                    type="button"
                    class="hover:text-base-content/80 transition-colors cursor-pointer"
                    @click="onClearAll()"
                >
                    {{ macNative ? '⌘L' : 'Ctrl+L' }} Clear
                </button>
            </div>
        </template>

        <template v-else>
            <NavBarProjectSwitcher v-if="layout.tabs === 'taskbar'" />
            <div
                v-if="layout.tabs === 'taskbar'"
                id="ld-taskbar-tabs"
                class="ld-taskbar-tabs"
                data-ld-part="tabs"
            ></div>
            <button
                v-if="!macNative"
                type="button"
                data-ld-part="live-state"
                :aria-pressed="pauseStore.is_paused"
                :title="
                    pauseStore.is_paused
                        ? $t('status_line.paused_hint')
                        : $t('status_line.live_hint', { address: settingsStore.serverAddress })
                "
                class="inline-flex items-center gap-1.5 px-2 rounded-md cursor-pointer transition-colors"
                :class="
                    pauseStore.is_paused
                        ? 'h-6 bg-warning/15 text-warning'
                        : 'h-6 text-success hover:bg-base-content/10'
                "
                @click="pauseStore.toggle()"
            >
                <span
                    aria-hidden="true"
                    class="size-1.5 rounded-full bg-current"
                ></span>
                {{ pauseStore.is_paused ? $t('status_line.paused') : $t('status_line.live') }}
                <kbd
                    v-if="layout.statusbar === 'keys'"
                    class="ld-key-hint"
                    >F2</kbd
                >
            </button>

            <span
                v-if="winNative"
                class="flex-1"
            ></span>
        </template>

        <!-- Keyed: a Teleport keeps the target it resolved on mount (null before the theme adds the host). -->
        <Teleport
            :key="searchHost ?? 'inline'"
            defer
            :to="searchHost ?? 'body'"
            :disabled="!searchHost"
        >
            <div
                class="relative flex flex-1 items-center min-w-0"
                :data-ld-expanded="searchExpanded || Boolean(query) || undefined"
            >
                <!-- Floating Autocomplete Menu -->
                <div
                    v-if="suggestionsOpen && suggestions.length > 0"
                    ref="suggestionsRef"
                    data-ld-part="terminal-suggestions"
                    class="absolute z-500 w-80 sm:w-96 max-h-64 overflow-y-auto rounded-md border border-base-content/20 bg-base-100 shadow-2xl font-mono text-xs flex flex-col p-1 backdrop-blur-md"
                    :class="nativeSearch ? 'right-0 top-full mt-1.5' : 'left-0 bottom-full mb-1.5'"
                >
                    <div
                        data-ld-part="terminal-suggestions-header"
                        class="flex items-center justify-between px-2 py-1 text-ld-2xs uppercase tracking-wider text-base-content/40 border-b border-base-content/10 font-sans"
                    >
                        <span>Terminal Commands</span>
                        <span>Tab · ↵ to run</span>
                    </div>
                    <div class="flex flex-col py-0.5">
                        <button
                            v-for="(item, idx) in suggestions"
                            :key="item.value"
                            type="button"
                            data-ld-part="terminal-suggestion-item"
                            :data-active="idx === selectedSuggestionIndex"
                            class="flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left transition-colors cursor-pointer text-xs"
                            :class="
                                idx === selectedSuggestionIndex
                                    ? 'bg-primary text-primary-content font-semibold'
                                    : 'text-base-content/85 hover:bg-base-content/10'
                            "
                            @mouseenter="selectedSuggestionIndex = idx"
                            @click="onSuggestionClick(item)"
                        >
                            <div class="flex items-center gap-2 min-w-0">
                                <span class="shrink-0 whitespace-nowrap font-mono">{{ item.label }}</span>
                                <span
                                    v-if="item.description"
                                    class="truncate text-ld-xs"
                                    :class="
                                        idx === selectedSuggestionIndex
                                            ? 'text-primary-content/80'
                                            : 'text-base-content/50'
                                    "
                                >
                                    {{ item.description }}
                                </span>
                            </div>
                            <span
                                v-if="item.badge"
                                data-ld-part="terminal-suggestion-badge"
                                class="shrink-0 text-[0.5625rem] uppercase px-1 py-0.5 rounded font-sans tracking-tight"
                                :class="
                                    idx === selectedSuggestionIndex
                                        ? 'bg-primary-content/20 text-primary-content'
                                        : 'bg-base-content/10 text-base-content/60'
                                "
                            >
                                {{ item.badge }}
                            </span>
                        </button>
                    </div>
                </div>

                <button
                    v-if="nativeSearch && !searchExpanded && !query"
                    type="button"
                    data-ld-part="search-trigger"
                    class="flex items-center gap-2 h-7 w-full text-xs text-base-content/65 hover:text-base-content cursor-pointer"
                    :title="`Spotlight (${macNative ? '⌘K' : 'Ctrl+K'}) · Filter (${macNative ? '⌘F' : 'Ctrl+F'})`"
                    @click="toggleSpotlight(true)"
                >
                    <ToolbarIcon
                        name="search"
                        class="size-3.5 shrink-0 opacity-75"
                    />
                    <span class="truncate">{{ $t('search') }}</span>
                    <kbd class="ld-mac-kbd ml-1">{{ macNative ? '⌘K' : 'Ctrl+K' }}</kbd>
                </button>
                <label
                    v-else
                    data-ld-part="search"
                    class="flex flex-1 items-center gap-2 min-w-0"
                >
                    <ToolbarIcon
                        v-if="nativeSearch"
                        name="search"
                        class="size-3.5 shrink-0 opacity-65"
                    />
                    <span
                        v-else
                        aria-hidden="true"
                        class="font-mono text-primary"
                        >›</span
                    >
                    <kbd
                        v-if="layout.statusbar === 'keys'"
                        class="ld-key-hint"
                        >F3</kbd
                    >
                    <input
                        ref="inputRef"
                        v-model="query"
                        type="text"
                        spellcheck="false"
                        :aria-label="$t('search')"
                        :placeholder="placeholderText"
                        class="flex-1 min-w-0 h-7 bg-transparent outline-none placeholder:text-base-content/45"
                        :class="
                            nativeSearch && !query.startsWith('/') ? 'font-sans text-xs' : 'font-mono text-[0.78rem]'
                        "
                        @input="
                            menuOpen = false;
                            browsingHistory = false;
                        "
                        @blur="onInputBlur"
                        @keydown="onInputKeydown"
                        @keydown.esc="onEscape"
                    />
                    <template v-if="nativeSearch">
                        <button
                            type="button"
                            :aria-label="$t('clear')"
                            class="grid place-items-center size-4 rounded-full opacity-50 hover:opacity-100 cursor-pointer"
                            @mousedown.prevent="clearInlineSearch"
                        >
                            <XMarkIcon class="size-3.5" />
                        </button>
                    </template>
                </label>
            </div>
        </Teleport>

        <SpotlightPalette
            :open="spotlightOpen"
            @close="spotlightOpen = false"
            @filter="applySpotlightFilter"
        />

        <button
            v-if="layout.statusbar === 'keys'"
            type="button"
            data-ld-part="clear-action"
            class="ld-clear-key"
            @click="onClearAll"
        >
            F8 Clear
        </button>

        <button
            v-if="query && !nativeSearch"
            type="button"
            :aria-label="$t('clear')"
            class="grid place-items-center size-6 rounded-md text-base-content/50 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
            @click="query = ''"
        >
            <XMarkIcon class="size-3.5" />
        </button>

        <div
            v-if="!isNativeStatusBar"
            class="contents"
            @click="menuOpen = false"
        >
            <button
                v-if="hasPendingUpdate && toastDismissed"
                type="button"
                class="inline-flex items-center px-1.5 h-5 rounded text-[0.625rem] font-medium bg-warning/15 text-warning hover:bg-warning/25 transition-colors cursor-pointer shrink-0 [-webkit-app-region:no-drag]"
                @click.stop="openSettings('updates')"
            >
                {{
                    updateStatus === 'ready'
                        ? $t('app_update_info.status_pill_ready')
                        : $t('app_update_info.status_pill_available')
                }}
            </button>
            <button
                type="button"
                class="inline-flex items-center px-1.5 h-6 rounded text-ld-xs text-base-content/55 hover:bg-base-content/10 hover:text-base-content transition-colors cursor-pointer shrink-0"
                title="Change theme"
                aria-haspopup="menu"
                @click.stop="openThemePopup"
            >
                {{ activeThemeLabel }}
            </button>
            <SshChip v-if="winNative" />
            <NavBarProjectSwitcher v-if="layout.tabs !== 'taskbar' && !macNative" />
        </div>

        <button
            v-if="!nativeSearch"
            type="button"
            :aria-label="$t('status_line.commands')"
            :aria-expanded="menuOpen"
            class="inline-flex h-6 items-center gap-px px-2 rounded-md border border-base-content/10 font-sans text-[0.7rem] font-medium leading-none text-base-content/60 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
            @click="menuOpen ? (menuOpen = false) : openMenu()"
        >
            {{ shortcut.replace(/(?<=[⌘⌥⇧⌃])\+/g, '') }}
        </button>

        <div
            v-show="menuOpen"
            ref="menuRef"
            role="menu"
            data-ld-part="menu"
            :aria-label="$t('status_line.commands')"
            class="z-400 w-56 flex flex-col p-1 rounded-lg border border-base-content/10 bg-base-100 shadow-xl"
            :class="macNative || winNative ? 'fixed right-3 top-15' : 'absolute right-3 bottom-10'"
            @click="onMenuClick"
            @keydown.esc="onMenuEscape"
        >
            <div
                v-show="menuView === 'root'"
                class="contents"
            >
                <NavBarSavedDumps />
                <NavBarAlwaysOnTop />
            </div>
            <NavBarSSH v-if="settingsStore.settings.show_ssh_button || macNative || winNative" />
            <NavBarEnvironments />
            <div
                v-show="menuView === 'root'"
                class="contents"
            >
                <ClearAll />
                <div
                    class="mt-1 border-t border-base-content/10 px-2 pb-1 pt-2 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/50"
                >
                    {{ $t('projects.connections') }}
                </div>
                <NavBarMCP />
                <NavBarXdebug />
                <div class="my-1 h-px bg-base-content/10"></div>
                <NavBarSettings />
            </div>
        </div>
    </footer>
</template>
