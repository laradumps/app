<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import {
    Cog6ToothIcon,
    FolderIcon,
    MagnifyingGlassIcon,
    PauseIcon,
    PlayIcon,
    Squares2X2Icon,
    TrashIcon
} from '@heroicons/vue/24/outline';
import IconPin from '@/components/Icons/IconPin.vue';
import IconPlug from '@/components/Icons/IconPlug.vue';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';
import { useAlwaysOnTop } from '@/composables/useAlwaysOnTop';
import { useMacNative } from '@/composables/useMacNative';
import { usePausePayloadStore } from '@/store/pauses';
import { useScreenStore } from '@/store/screen';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useViewSummary } from '@/composables/useActiveView';
import { openSettings } from '@/composables/usePages';
import { useTerminalCli } from '@/composables/useTerminalCli';

const props = defineProps<{
    open: boolean;
}>();

const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'filter', query: string): void;
}>();

interface PaletteItem {
    id: string;
    label: string;
    group: string;
    hint?: string;
    kbd?: string;
    icon: any;
    run: () => void | Promise<void>;
}

const inputRef = ref<HTMLInputElement | null>(null);
const listRef = ref<HTMLElement | null>(null);
const query = ref('');
const selectedIndex = ref(0);

const macNative = useMacNative();
const pauseStore = usePausePayloadStore();
const screenStore = useScreenStore();
const currentProjectStore = useCurrentProject();
const savedStore = useSavedDumpsStore();
const { canClear } = useViewSummary();
const { isAlwaysOnTop, toggleAlwaysOnTop } = useAlwaysOnTop('main');
const terminalCli = useTerminalCli();

const modKey = computed(() => (macNative.value ? '⌘' : 'Ctrl+'));

const formatScreen = (name: string) => name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const items = computed<PaletteItem[]>(() => {
    const raw = query.value.trim();

    if (raw.startsWith('/')) {
        return terminalCli.getSuggestionsFor(raw).map((suggestion) => ({
            id: `cli:${suggestion.value}`,
            label: suggestion.label,
            group: 'Terminal Command',
            hint: suggestion.description,
            kbd: suggestion.badge,
            icon: MagnifyingGlassIcon,
            run: async () => {
                const cmdName = suggestion.value.replace(/^\//, '').split(/\s+/)[0];
                const cmd = terminalCli.findCommand(cmdName);
                if (cmd?.getSuggestions && !suggestion.value.includes(' ') && raw !== suggestion.value) {
                    query.value = `${suggestion.value} `;
                    return;
                }
                await terminalCli.runCommand(suggestion.value);
                emit('close');
            }
        }));
    }

    const list: PaletteItem[] = [];
    const q = raw.toLowerCase();

    if (raw) {
        list.push({
            id: 'filter-dumps',
            label: `Filter dumps for "${raw}"`,
            group: 'Search',
            kbd: '↵',
            icon: MagnifyingGlassIcon,
            run: () => {
                emit('filter', raw);
                emit('close');
            }
        });
    }

    const actions: PaletteItem[] = [
        {
            id: 'pin',
            label: isAlwaysOnTop.value ? 'Unpin Window (Always on Top)' : 'Pin Window (Always on Top)',
            group: 'Actions',
            hint: isAlwaysOnTop.value ? 'Pinned' : undefined,
            icon: IconPin,
            run: () => {
                toggleAlwaysOnTop();
                emit('close');
            }
        },
        {
            id: 'pause',
            label: pauseStore.is_paused ? 'Resume Dumps' : 'Pause Dumps',
            group: 'Actions',
            kbd: `${modKey.value}P`,
            icon: pauseStore.is_paused ? PlayIcon : PauseIcon,
            run: () => {
                pauseStore.toggle();
                emit('close');
            }
        },
        ...(canClear.value
            ? [
                  {
                      id: 'clear',
                      label: 'Clear Current Screen',
                      group: 'Actions',
                      kbd: `${modKey.value}L`,
                      icon: TrashIcon,
                      run: () => {
                          window.dispatchEvent(new Event('ld-clear-screen'));
                          emit('close');
                      }
                  }
              ]
            : []),
        {
            id: 'clear-all',
            label: 'Clear All Screens',
            group: 'Actions',
            icon: TrashIcon,
            run: () => {
                window.dispatchEvent(new Event('ld-clear-all'));
                emit('close');
            }
        },
        {
            id: 'xdebug',
            label: 'Toggle Xdebug Inspector',
            group: 'Connections',
            icon: IconPlug,
            run: () => {
                window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: 'xdebug' }));
                emit('close');
            }
        },
        ...(currentProjectStore.projectInfo?.path
            ? [
                  {
                      id: 'lens',
                      label: 'Toggle LaraDumps Lens',
                      group: 'Connections',
                      icon: IconPlug,
                      run: () => {
                          window.dispatchEvent(new Event('ld-toggle-lens'));
                          emit('close');
                      }
                  }
              ]
            : []),
        ...(savedStore.count > 0
            ? [
                  {
                      id: 'saved',
                      label: 'Saved Dumps',
                      group: 'Navigate',
                      hint: String(savedStore.count),
                      icon: FolderIcon,
                      run: () => {
                          window.dispatchEvent(new Event('ld-open-saved'));
                          emit('close');
                      }
                  }
              ]
            : []),
        ...screenStore.allVisible().map((screen) => ({
            id: `screen:${screen.screen_name}`,
            label: `Go to ${formatScreen(screen.screen_name)}`,
            group: 'Screens',
            hint: screen.screen_name === screenStore.screen ? 'Active' : undefined,
            icon: Squares2X2Icon,
            run: () => {
                screenStore.activeScreen(screen.screen_name);
                emit('close');
            }
        })),
        {
            id: 'settings',
            label: 'Open Settings',
            group: 'Navigate',
            kbd: `${modKey.value},`,
            icon: Cog6ToothIcon,
            run: () => {
                openSettings();
                emit('close');
            }
        }
    ];

    for (const action of actions) {
        if (!q || action.label.toLowerCase().includes(q) || action.group.toLowerCase().includes(q)) {
            list.push(action);
        }
    }

    return list;
});

watch(items, () => {
    selectedIndex.value = 0;
});

watch(
    () => props.open,
    async (isOpen) => {
        if (!isOpen) return;
        query.value = '';
        selectedIndex.value = 0;
        await nextTick();
        inputRef.value?.focus();
    }
);

const scrollActive = () => {
    nextTick(() => {
        const el = listRef.value?.querySelector<HTMLElement>('[data-active="true"]');
        el?.scrollIntoView({ block: 'nearest' });
    });
};

const onKeydown = async (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
        event.preventDefault();
        emit('close');
        return;
    }
    if (!items.value.length) return;

    if (event.key === 'ArrowDown') {
        event.preventDefault();
        selectedIndex.value = (selectedIndex.value + 1) % items.value.length;
        scrollActive();
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        selectedIndex.value = (selectedIndex.value - 1 + items.value.length) % items.value.length;
        scrollActive();
    } else if (event.key === 'Enter') {
        event.preventDefault();
        await items.value[selectedIndex.value]?.run();
    }
};
</script>

<template>
    <Teleport to="body">
        <div
            v-if="open"
            role="dialog"
            aria-modal="true"
            aria-label="Spotlight"
            class="fixed inset-0 z-[9999] flex items-start justify-center pt-14 px-4 bg-black/45 backdrop-blur-[2px]"
            @mousedown.self="emit('close')"
        >
            <div class="w-full max-w-lg rounded-xl border border-base-content/15 bg-base-100 shadow-2xl overflow-hidden text-base-content">
                <div class="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-base-content/10">
                    <ToolbarIcon
                        name="search"
                        class="size-4 text-primary shrink-0"
                    />
                    <input
                        ref="inputRef"
                        v-model="query"
                        type="text"
                        spellcheck="false"
                        placeholder="Filter dumps, jump to screen, or run a command..."
                        class="flex-1 min-w-0 bg-transparent text-xs text-base-content placeholder:text-base-content/45 outline-none"
                        @keydown="onKeydown"
                    />
                    <kbd class="font-mono text-ld-2xs px-1.5 py-0.5 rounded border border-base-content/15 text-base-content/55">Esc</kbd>
                </div>

                <div
                    ref="listRef"
                    class="max-h-72 overflow-y-auto p-1.5 space-y-0.5 text-xs"
                >
                    <button
                        v-for="(item, idx) in items"
                        :key="item.id"
                        type="button"
                        :data-active="idx === selectedIndex"
                        class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left cursor-pointer transition-colors"
                        :class="
                            idx === selectedIndex
                                ? 'bg-primary text-primary-content font-medium'
                                : 'text-base-content/85 hover:bg-base-content/8'
                        "
                        @mouseenter="selectedIndex = idx"
                        @click="item.run()"
                    >
                        <span class="flex items-center gap-2 min-w-0">
                            <component
                                :is="item.icon"
                                class="size-3.5 shrink-0 opacity-80"
                            />
                            <span class="truncate">{{ item.label }}</span>
                            <span
                                v-if="item.hint"
                                class="shrink-0 text-ld-2xs"
                                :class="idx === selectedIndex ? 'text-primary-content/75' : 'text-base-content/45'"
                            >
                                {{ item.hint }}
                            </span>
                        </span>
                        <kbd
                            v-if="item.kbd"
                            class="shrink-0 font-mono text-ld-2xs px-1 py-0.5 rounded"
                            :class="idx === selectedIndex ? 'text-primary-content/85' : 'text-base-content/50'"
                        >
                            {{ item.kbd }}
                        </kbd>
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>
