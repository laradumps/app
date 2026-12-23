<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { ChevronDownIcon, FolderIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useCurrentProject } from '@ui/stores/current-project';
import { useXDebug } from '@/store/xdebug';
import { useTerminalCli, type TerminalSuggestion } from '@/composables/useTerminalCli';
import { useProjectSwitching } from '@/composables/useProjectSwitching';
import { useThemeMenu } from '@/composables/useThemeMenu';
import { themeName } from '../../../shared/theme';
import { appPlatform } from '../../../shared/platform';
import BetaBadge from '@/components/app/BetaBadge.vue';
import ClearAll from '@/components/common/ClearAll.vue';
import NavBarSavedDumps from '@/components/navbar/NavBarSavedDumps.vue';
import NavBarSSH from '@/components/navbar/NavBarSSH.vue';
import ProjectInstall from '@/components/navbar/ProjectInstall.vue';
import { usePausePayloadStore } from '@/store/pauses';

const globalSearch = useGlobalSearchStore();
const screenStore = useScreenStore();
const settingsStore = useSettingsStore();
const currentProjectStore = useCurrentProject();
const xDebugStore = useXDebug();
const terminalCli = useTerminalCli();
const pauseStore = usePausePayloadStore();

const { popupProjects } = useProjectSwitching();
const { openThemePopup } = useThemeMenu();

const openProjectSwitcher = (event: MouseEvent) => {
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    popupProjects({ x: Math.round(rect.left), y: Math.round(rect.top - 4) });
};

const inputRef = ref<HTMLInputElement | null>(null);
const outputScrollRef = ref<HTMLElement | null>(null);
const query = ref(globalSearch.search);
const isFocused = ref(false);
const acOpen = ref(false);
const selectedIndex = ref(0);
const browsingHistory = ref(false);

const projectLabel = computed(() => {
    const info = currentProjectStore.projectInfo;
    if (!info?.project) return '~/laradumps';
    return `~/${info.project}`;
});

const activeThemeLabel = computed(() => {
    const installed = settingsStore.settings.installed_themes || [];
    const active = installed.find((t) => themeName(t.id) === settingsStore.settings.theme);
    return active?.name || settingsStore.settings.theme;
});

const isXdebugOn = computed(() => Boolean(xDebugStore.current?.project_path));

const toggleXdebug = () => window.dispatchEvent(new Event('ld-toggle-xdebug'));

const suggestions = computed<TerminalSuggestion[]>(() =>
    terminalCli.getSuggestionsFor(query.value, { allowEmpty: acOpen.value })
);

const showSuggestions = computed(
    () => (acOpen.value || query.value.length > 0) && suggestions.value.length > 0 && !browsingHistory.value
);

const isCmdMode = computed(() => {
    if (!query.value.trim()) return false;
    return terminalCli.isCommandInput(query.value) || suggestions.value.length > 0;
});

// Highlighted first token vs rest for the visual mirror
const typedParts = computed(() => {
    const val = query.value;
    if (!val) return { first: '', rest: '', validCmd: false };
    const spaceIdx = val.indexOf(' ');
    const first = spaceIdx === -1 ? val : val.slice(0, spaceIdx);
    const rest = spaceIdx === -1 ? '' : val.slice(spaceIdx);
    const validCmd = Boolean(terminalCli.findCommand(first));
    return { first, rest, validCmd };
});

// Inline dim ghost completion text (e.g. typed "the" -> ghost "me")
const ghostText = computed(() => {
    const val = query.value;
    if (!val || !suggestions.value.length) return '';
    const active = suggestions.value[selectedIndex.value] || suggestions.value[0];
    if (!active) return '';
    if (active.value.toLowerCase().startsWith(val.toLowerCase())) {
        return active.value.slice(val.length);
    }
    return '';
});

const suggestionHeader = computed(() => {
    const val = query.value.trim();
    if (!val) return 'Commands';
    const first = suggestions.value[0];
    if (first?.isArgument) {
        const cmd = val.replace(/^\//, '').split(/\s+/)[0];
        return `${cmd} — arguments`;
    }
    return `Commands matching "${val}"`;
});

let filterTimer: ReturnType<typeof setTimeout> | undefined;

watch(suggestions, () => {
    selectedIndex.value = 0;
});

watch(query, (value) => {
    clearTimeout(filterTimer);
    if (!value.trim()) {
        globalSearch.clear();
        return;
    }
    // If the user is typing a command or completing one, don't filter the dumps list.
    if (terminalCli.isCommandInput(value) || terminalCli.getSuggestionsFor(value).length > 0) {
        return;
    }
    // Free text auto-filters dumps in real time.
    filterTimer = setTimeout(() => {
        globalSearch.search = value;
    }, 120);
});

watch(
    () => globalSearch.search,
    (value) => {
        if (!value && query.value && !terminalCli.isCommandInput(query.value)) {
            query.value = '';
        }
    }
);

watch(
    () => terminalCli.outputs.value.length,
    async () => {
        await nextTick();
        if (outputScrollRef.value) {
            outputScrollRef.value.scrollTop = outputScrollRef.value.scrollHeight;
        }
    }
);

const focusInput = () => {
    inputRef.value?.focus();
};

const applySuggestion = (item: TerminalSuggestion, keepOpenForArgs = true) => {
    if (!item) return;
    browsingHistory.value = false;
    if (!item.isArgument && item.hasArgs) {
        query.value = `${item.value} `;
        acOpen.value = keepOpenForArgs;
    } else {
        query.value = item.value;
        acOpen.value = false;
    }
    selectedIndex.value = 0;
    nextTick(() => {
        focusInput();
        inputRef.value?.setSelectionRange(query.value.length, query.value.length);
    });
};

const handleKeydown = async (event: KeyboardEvent) => {
    if (event.key === 'Tab') {
        event.preventDefault();
        browsingHistory.value = false;

        if (!query.value.trim() && !acOpen.value) {
            acOpen.value = true;
            selectedIndex.value = 0;
            return;
        }

        const list = suggestions.value;
        if (list.length > 0) {
            const current = list[selectedIndex.value] || list[0];
            // If already exactly matching a single argument suggestion and there are multiple, cycle forward.
            if (current.isArgument && query.value.toLowerCase() === current.value.toLowerCase() && list.length > 1) {
                selectedIndex.value = (selectedIndex.value + 1) % list.length;
                applySuggestion(list[selectedIndex.value], false);
            } else {
                applySuggestion(current, true);
            }
        }
        return;
    }

    if (event.key === 'ArrowDown') {
        if (showSuggestions.value) {
            event.preventDefault();
            selectedIndex.value = (selectedIndex.value + 1) % suggestions.value.length;
            return;
        }
        const next = terminalCli.navigateHistory('down');
        if (next !== null) {
            event.preventDefault();
            browsingHistory.value = true;
            query.value = next;
        }
        return;
    }

    if (event.key === 'ArrowUp') {
        if (showSuggestions.value) {
            event.preventDefault();
            selectedIndex.value = (selectedIndex.value - 1 + suggestions.value.length) % suggestions.value.length;
            return;
        }
        const prev = terminalCli.navigateHistory('up');
        if (prev !== null) {
            event.preventDefault();
            browsingHistory.value = true;
            query.value = prev;
        }
        return;
    }

    if (event.key === 'Escape') {
        event.preventDefault();
        if (acOpen.value) {
            acOpen.value = false;
        } else if (query.value) {
            query.value = '';
            globalSearch.clear();
        }
        return;
    }

    if (event.key === 'Enter') {
        event.preventDefault();
        browsingHistory.value = false;
        const raw = query.value.trim();

        if (showSuggestions.value && suggestions.value.length > 0) {
            const pick = suggestions.value[selectedIndex.value] || suggestions.value[0];
            if (pick) {
                if (!pick.isArgument && pick.hasArgs) {
                    applySuggestion(pick, true);
                    return;
                }
                const exactMatch =
                    raw && selectedIndex.value === 0
                        ? suggestions.value.find((s) => s.value.toLowerCase() === raw.toLowerCase())
                        : undefined;
                const target = exactMatch ? exactMatch.value : pick.value;
                const ok = await terminalCli.runCommand(target);
                if (ok || target.startsWith('/')) {
                    query.value = '';
                    acOpen.value = false;
                }
                return;
            }
        }

        if (!raw) return;

        if (terminalCli.isCommandInput(raw)) {
            const ok = await terminalCli.runCommand(raw);
            if (ok || raw.startsWith('/')) {
                query.value = '';
                acOpen.value = false;
            }
            return;
        }

        globalSearch.search = raw;
        acOpen.value = false;
    }
};

const onGlobalKeydown = (event: KeyboardEvent) => {
    const isMod = appPlatform === 'darwin' ? event.metaKey : event.ctrlKey;
    if (isMod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusInput();
    }
};

const onInput = () => {
    browsingHistory.value = false;
    acOpen.value = query.value.length > 0;
};

const lineToneClass = (tone?: string) => {
    if (tone === 'success') return 'text-[#4ec962]';
    if (tone === 'info') return 'text-[#56b6c2]';
    if (tone === 'warning') return 'text-[#e5c07b]';
    if (tone === 'error') return 'text-[#ef6b6b]';
    if (tone === 'muted') return 'text-[#737373]';
    return 'text-[#d4d4d4]';
};

const onMenuAction = (_event: unknown, name: string) => {
    if (name === 'pause') pauseStore.toggle();
    else if (name === 'find') focusInput();
    else if (name === 'saved') window.dispatchEvent(new Event('ld-open-saved'));
    else if (name === 'clear-all') window.dispatchEvent(new Event('ld-clear-all'));
    else if (name === 'always-on-top') window.dispatchEvent(new Event('ld-toggle-always-on-top'));
};
const onWindowMenuAction = (event: Event) => onMenuAction(null, (event as CustomEvent<string>).detail);

watch(
    () => pauseStore.is_paused,
    (paused) => window.ipcRenderer.send('menu:state', { paused }),
    { immediate: true }
);

onMounted(() => {
    window.addEventListener('keydown', onGlobalKeydown);
    window.addEventListener('ld-menu-action', onWindowMenuAction);
    window.ipcRenderer.on('menu:action', onMenuAction);
    window.ipcRenderer.on('app:local-shortcut-execute::global_search', focusInput);
    nextTick(() => focusInput());
});

onUnmounted(() => {
    clearTimeout(filterTimer);
    window.removeEventListener('keydown', onGlobalKeydown);
    window.removeEventListener('ld-menu-action', onWindowMenuAction);
    window.ipcRenderer.removeListener('menu:action', onMenuAction);
    window.ipcRenderer.removeListener('app:local-shortcut-execute::global_search', focusInput);
});
</script>

<template>
    <div
        data-ld-part="statusbar"
        data-ld-terminal-dock
        class="ld-terminal-dock relative shrink-0 border-t border-[#222222] bg-[#101010] px-3 pt-2 pb-2.5 select-none"
    >
        <div hidden>
            <ClearAll />
            <NavBarSavedDumps />
            <NavBarSSH />
        </div>
        <ProjectInstall />
        <!-- Inline Terminal Command Output Log (collapsible/dismissible) -->
        <div
            v-if="terminalCli.outputs.value.length > 0"
            ref="outputScrollRef"
            data-ld-part="terminal-output"
            class="mb-2 max-h-40 overflow-y-auto rounded-md border border-[#222222] bg-[#0b0b0b] divide-y divide-[#171717] select-text"
        >
            <div
                class="sticky top-0 z-10 flex items-center justify-between px-2.5 py-1 bg-[#141414] border-b border-[#222222] text-ld-2xs text-[#737373]"
            >
                <span>terminal output ({{ terminalCli.outputs.value.length }})</span>
                <button
                    type="button"
                    class="inline-flex items-center gap-1 text-[#8a8a8a] hover:text-[#e2e2e2] cursor-pointer"
                    @click="terminalCli.clearOutputs()"
                >
                    <span>dismiss</span>
                    <XMarkIcon class="size-3" />
                </button>
            </div>
            <div
                v-for="entry in terminalCli.outputs.value"
                :key="entry.id"
                class="px-3 py-2 text-ld-xs leading-relaxed"
            >
                <div class="flex items-center gap-2 text-ld-2xs text-[#666]">
                    <span>{{ entry.time }}</span>
                    <span class="text-[#4ec962] font-semibold">❯ {{ entry.command }}</span>
                </div>
                <div class="mt-0.5 space-y-0.5 whitespace-pre-wrap">
                    <div
                        v-for="(line, idx) in entry.lines"
                        :key="idx"
                        :class="lineToneClass(line.tone)"
                    >
                        {{ line.text }}
                    </div>
                </div>
            </div>
        </div>

        <!-- Upward Autocomplete Popover -->
        <div
            v-if="showSuggestions"
            data-ld-part="terminal-suggestions"
            class="absolute left-3 right-3 bottom-full mb-1.5 rounded-lg border border-[#2d2d2d] bg-[#141414] shadow-2xl overflow-hidden z-200"
        >
            <div
                data-ld-part="terminal-suggestions-header"
                class="px-3 py-1.5 border-b border-[#232323] bg-[#181818] flex items-center justify-between text-ld-xs text-[#8a8a8a]"
            >
                <span>{{ suggestionHeader }}</span>
                <span class="hidden sm:flex items-center gap-2 text-ld-2xs">
                    <span><kbd class="px-1 py-0.5 rounded bg-[#242424] text-[#d4d4d4]">Tab</kbd> complete</span>
                    <span><kbd class="px-1 py-0.5 rounded bg-[#242424] text-[#d4d4d4]">↑↓</kbd> select</span>
                    <span><kbd class="px-1 py-0.5 rounded bg-[#242424] text-[#d4d4d4]">Enter</kbd> run</span>
                </span>
            </div>
            <div class="max-h-56 overflow-y-auto py-1">
                <div
                    v-for="(item, idx) in suggestions"
                    :key="`${item.value}-${idx}`"
                    data-ld-part="terminal-suggestion-item"
                    :data-active="idx === selectedIndex ? 'true' : undefined"
                    class="px-3 py-1.5 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                    :class="idx === selectedIndex ? 'bg-[#20374f] text-white' : 'text-[#d4d4d4] hover:bg-[#1c1c1c]'"
                    @mousedown.prevent="applySuggestion(item, true)"
                >
                    <div class="flex items-center gap-2 min-w-0">
                        <span
                            v-if="item.swatch"
                            class="size-2.5 rounded-full shrink-0 border border-white/20"
                            :style="{ background: item.swatch }"
                        ></span>
                        <span class="font-semibold shrink-0">{{ item.label }}</span>
                        <span
                            v-if="item.description"
                            class="text-ld-xs truncate"
                            :class="idx === selectedIndex ? 'text-[#c7dff8]' : 'text-[#737373]'"
                        >
                            {{ item.description }}
                        </span>
                    </div>
                    <span
                        v-if="item.badge"
                        data-ld-part="terminal-suggestion-badge"
                        class="text-ld-2xs shrink-0"
                        :class="idx === selectedIndex ? 'text-[#93c5fd]' : 'text-[#56b6c2]'"
                    >
                        {{ item.badge }}
                    </span>
                </div>
            </div>
        </div>

        <!-- Warp-style Prompt Box -->
        <div
            data-ld-part="search"
            class="ld-terminal-prompt-box rounded-lg border px-3 py-2 transition-colors cursor-text"
            :class="isFocused ? 'border-[#3b3b3b] bg-[#0b0b0b]' : 'border-[#252525] bg-[#0c0c0c]'"
            @click="focusInput"
        >
            <!-- Context Chips Row (Warp [📁 ~] style) -->
            <div class="flex items-center justify-between gap-2 mb-1.5 text-ld-xs">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <button
                        type="button"
                        data-testid="terminal-project-switcher"
                        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[#282828] bg-[#161616] text-[#cccccc] hover:bg-[#202020] hover:border-[#3a3a3a] hover:text-white transition-colors cursor-pointer"
                        title="Switch project"
                        aria-haspopup="menu"
                        @click.stop="openProjectSwitcher"
                    >
                        <FolderIcon class="size-3 text-[#8a8a8a]" />
                        <span class="truncate max-w-[11.25rem]">{{ projectLabel }}</span>
                        <ChevronDownIcon class="size-3 text-[#737373]" />
                    </button>
                    <span
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#222222] bg-[#131313] text-[#9ca3af]"
                    >
                        <span class="text-[#4ec962]">#</span>
                        <span>{{ screenStore.screen }}</span>
                    </span>
                    <button
                        type="button"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#222222] bg-[#131313] text-[#8a8a8a] hover:bg-[#202020] hover:border-[#3a3a3a] hover:text-white transition-colors cursor-pointer"
                        title="Change theme"
                        aria-haspopup="menu"
                        @click.stop="openThemePopup"
                    >
                        <span>theme:</span>
                        <span class="text-[#dcdcdc]">{{ activeThemeLabel }}</span>
                    </button>
                    <button
                        v-if="globalSearch.search"
                        type="button"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#264f78] bg-[#132234] text-[#93c5fd] hover:text-white cursor-pointer"
                        title="Clear active filter"
                        @click.stop="
                            globalSearch.clear();
                            query = '';
                        "
                    >
                        <span>filter: {{ globalSearch.search }}</span>
                        <XMarkIcon class="size-3" />
                    </button>
                </div>

                <div class="hidden sm:flex items-center gap-2 text-ld-2xs text-[#666666] shrink-0">
                    <BetaBadge variant="terminal" />
                    <button
                        type="button"
                        class="cursor-pointer hover:text-[#d4d4d4]"
                        :class="isXdebugOn ? 'text-[#4ec962]' : ''"
                        @click.stop="toggleXdebug"
                    >
                        xdebug: {{ isXdebugOn ? 'on' : 'off' }}
                    </button>
                    <template v-if="settingsStore.settings.mcp_enabled">
                        <span>·</span>
                        <span>mcp :{{ settingsStore.settings.mcp_port || 3002 }}</span>
                    </template>
                </div>
            </div>

            <!-- Interactive Input Line with Blinking Bar Cursor (▌) & Ghost Text -->
            <div class="relative flex items-center text-ld-md leading-6">
                <span class="mr-2 font-bold text-[#4ec962] select-none">❯</span>

                <div class="relative flex-1 min-w-0">
                    <div class="whitespace-pre overflow-hidden pointer-events-none h-6 flex items-center">
                        <template v-if="query">
                            <span :class="typedParts.validCmd ? 'text-[#4ec962] font-semibold' : 'text-[#e8e8e8]'">{{
                                typedParts.first
                            }}</span>
                            <span class="text-[#e8e8e8]">{{ typedParts.rest }}</span>
                        </template>
                        <span
                            class="ld-terminal-cursor inline-block w-[0.15625rem] h-4 -mb-px bg-[#4ec962] rounded-[0.0625rem]"
                            :class="isFocused ? 'ld-cursor-blink' : 'opacity-40'"
                        ></span>
                        <span
                            v-if="ghostText"
                            class="text-[#555555]"
                            >{{ ghostText }}</span
                        >
                        <span
                            v-else-if="!query"
                            class="text-[#4d4d4d] ml-1 text-xs"
                            >type a command (theme, screen, filter, help) or search dumps...</span
                        >
                    </div>

                    <input
                        ref="inputRef"
                        v-model="query"
                        type="text"
                        autocomplete="off"
                        spellcheck="false"
                        aria-label="Terminal command or dump filter"
                        class="absolute inset-0 w-full h-full opacity-0 cursor-text"
                        @focus="isFocused = true"
                        @blur="
                            isFocused = false;
                            acOpen = false;
                        "
                        @input="onInput"
                        @keydown="handleKeydown"
                    />
                </div>

                <span class="hidden sm:inline-flex items-center gap-1 text-ld-2xs text-[#666666] ml-2 shrink-0">
                    <span
                        v-if="query && !isCmdMode"
                        class="px-1.5 py-0.5 rounded bg-[#132234] border border-[#264f78] text-[#93c5fd]"
                        >filter</span
                    >
                    <kbd
                        v-else
                        class="px-1.5 py-0.5 rounded bg-[#181818] border border-[#2a2a2a] text-[#8a8a8a]"
                        >Tab</kbd
                    >
                </span>
            </div>
        </div>
    </div>
</template>
