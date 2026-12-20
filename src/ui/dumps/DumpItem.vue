<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import RepeatBadge from '@ui/repeats/RepeatBadge.vue';
import { keyTarget } from '@ui/utils/keyTarget';
import { varLabel } from '@ui/utils/helpers';
import DumpJson from '@ui/dumps/DumpJson.vue';
import DumpModel from '@ui/dumps/DumpModel.vue';
import DumpTable from '@ui/dumps/DumpTable.vue';
import DumpHTML from '@ui/dumps/DumpHTML.vue';
import DumpTimeTrack from '@ui/dumps/DumpTimeTrack.vue';
import DumpPause from '@ui/dumps/DumpPause.vue';
import DumpContains from '@ui/dumps/DumpContains.vue';
import DumpMailable from '@ui/dumps/DumpMailable.vue';
import DumpIsJson from '@ui/dumps/DumpIsJson.vue';
import DumpQuery from '@ui/dumps/DumpQuery.vue';
import { Payload } from '@ui/types/Payload';
import DumpDump from '@ui/dumps/DumpDump.vue';
import DumpGrouped from '@ui/dumps/DumpGrouped.vue';
import { useCollapse } from '@ui/stores/collapse';
import { useSettingsStore } from '@ui/stores/settings';
import dayjs from 'dayjs';
import {
    TrashIcon,
    ClipboardIcon,
    BookmarkIcon,
    ExclamationTriangleIcon,
    ChevronDownIcon
} from '@heroicons/vue/24/outline';
import { PauseIcon } from '@heroicons/vue/20/solid';
import { usePayloadStore } from '@ui/stores/payload';
import VueJsonPretty from 'vue-json-pretty';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';
import { isDumpTree, oneLine, toPhp, toPlain, type Node } from '@ui/utils/dumpTree';
import { appPlatform, isViewer } from '../../shared/platform';
import { regionClock } from '@ui/utils/dumpGrouping';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useDumpSelection, type DumpCommand } from '@ui/composables/useDumpSelection';

defineOptions({ name: 'DumpItem' });

const collapseStore = useCollapse();
const payloadStore = usePayloadStore();
const settingsStore = useSettingsStore();
const toast = useToastStore();
const { t } = useI18n({ useScope: 'global' });

const open = ref(true);
// Collapsed rows show only the toggle (and a saved bookmark); the other actions keep their slot, so the
// toggle never moves, and come back on hover or keyboard focus.
const quietWhenCollapsed = computed(() =>
    open.value
        ? ''
        : 'opacity-0 pointer-events-none group-hover/item:opacity-100 group-hover/item:pointer-events-auto group-focus-within/actions:opacity-100 group-focus-within/actions:pointer-events-auto'
);
const openOptions = ref(false);
const menuX = ref(0);
const menuY = ref(0);
const selfId = Math.random().toString(36).slice(2);
const showContext = ref(true);

const savedStore = useSavedDumpsStore();
const isSaved = computed(() => savedStore.exists(props.payload.id));
const inSavedWindow = computed(() => new URLSearchParams(window.location.search).get('screen') === 'saved');

// Screen windows only show a copy; the main window owns the dumps (and mirrors removals to a live).
const removeDump = () => {
    const screen = new URLSearchParams(window.location.search).get('screen');
    if (screen && screen !== 'default') {
        window.ipcRenderer.send('screen-dumps:remove', { id: props.payload.id });
    } else {
        payloadStore.removePayload(props.payload.id);
    }
};

const onSaveDump = () => {
    savedStore.add(props.payload);
    toast.show(t('toast_added_to_saved'), 'success');
};
const onRemoveFromSaved = () => {
    if (inSavedWindow.value) {
        window.ipcRenderer.send('saved-dumps:remove', { id: props.payload.id });
        toast.show(t('toast_removed_successfully'), 'success');
        return;
    }

    savedStore.remove(props.payload.id);
    toast.show(t('toast_removed_successfully'), 'success');
};

const wrapperRef = ref<HTMLElement | null>(null);
const contentRef = ref<HTMLElement | null>(null);

const NATIVE_MENU_ACTIONS: Record<string, () => void> = {
    copy: () => deleteDump(props.payload.id),
    php: () => deleteDump(props.payload.id, 'php'),
    save: () => onSaveDump(),
    unsave: () => onRemoveFromSaved(),
    delete: () => removeDump()
};
const nativeContextMenu = async () => {
    select();
    const saveItem = inSavedWindow.value
        ? [{ id: 'unsave', label: t('remove_from_saved') }]
        : isViewer
          ? []
          : [{ id: isSaved.value ? 'unsave' : 'save', label: isSaved.value ? t('remove_from_saved') : t('save_dump') }];
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        items: [
            { id: 'copy', label: t('copy'), accelerator: 'Ctrl+C' },
            ...(valueNode.value ? [{ id: 'php', label: t('copy_as_php') }] : []),
            ...saveItem,
            ...(!inSavedWindow.value && !isViewer
                ? [{ separator: true }, { id: 'delete', label: t('delete'), accelerator: 'Delete' }]
                : [])
        ]
    });
    if (picked) NATIVE_MENU_ACTIONS[picked]?.();
};

const onContextMenu = (e: MouseEvent) => {
    if (props.payload.type === 'table') {
        return;
    }

    e.preventDefault();
    e.stopPropagation();

    if (appPlatform === 'win32' && !isViewer) {
        void nativeContextMenu();
        return;
    }

    window.dispatchEvent(new CustomEvent('ld-context-open', { detail: selfId }));

    menuX.value = e.clientX;
    menuY.value = e.clientY;

    openOptions.value = true;
};

const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
        openOptions.value = false;
    }
};

const onOtherContextOpen = (e: Event) => {
    const ce = e as CustomEvent<string>;
    if (ce.detail !== selfId) {
        openOptions.value = false;
    }
};

const props = defineProps<{
    payload: Payload;
    showTime: boolean;
    fileInHeader?: boolean;
    burstRole?: 'single' | 'first' | 'middle' | 'last';
    burstCount?: number;
    burstCollapsed?: boolean;
}>();

const emit = defineEmits<{
    (e: 'toggle-burst'): void;
}>();

const nativeSkin = useNativeSkin();
const { isTerminal, layout } = useThemeLayout();
const dumpVar = computed(() => varLabel(props.payload.dump?.variable_name));
const isCleanDump = computed(() => nativeSkin.value && !isTerminal.value && !layout.value.dump);
const { selectedId } = useDumpSelection();
const isSelected = computed(() => (nativeSkin.value || isTerminal.value) && selectedId.value === props.payload.id);
const select = () => {
    if (nativeSkin.value || isTerminal.value) selectedId.value = props.payload.id;
};
const onDumpCommand = (event: Event) => {
    const { id, cmd } = (event as CustomEvent<{ id: string; cmd: DumpCommand }>).detail;
    if (id !== props.payload.id) return;
    if (cmd === 'toggle') open.value = !open.value;
    else if (cmd === 'copy') deleteDump(props.payload.id);
    else if (cmd === 'delete' && !inSavedWindow.value && !isViewer) removeDump();
    else if (cmd === 'open')
        wrapperRef.value
            ?.closest('[data-ld-part=dump]')
            ?.querySelector<HTMLElement>('[data-ld-part=dump-meta] a[href]')
            ?.click();
};
onMounted(() => window.addEventListener('ld-dump-command', onDumpCommand));
onUnmounted(() => window.removeEventListener('ld-dump-command', onDumpCommand));

/** The dumped value as one tree node (dump, json, or a model's attributes and relations together), or null. */
const valueNode = computed<{ node: Node; head?: string } | null>(() => {
    const p = props.payload;
    if (p.type === 'model' && p.model) {
        const parts = [p.model.attributes?.[0], p.model.relations?.[0]] as unknown[];
        const k = parts.flatMap((v) =>
            isDumpTree(v) && v.ld && typeof v.ld === 'object' ? ((v.ld as { k?: [] }).k ?? []) : []
        );
        return { node: { t: 'a', n: k.length, k }, head: p.model.className };
    }
    const dumped: unknown = p.dump?.dump ?? p.json?.string;
    if (isDumpTree(dumped)) return { node: dumped.ld };
    const scalar =
        ['number', 'boolean'].includes(typeof dumped) ||
        (typeof dumped === 'string' && !/^<pre class=["']?sf-dump/.test(dumped));
    return scalar ? { node: dumped as Node } : null;
});

const collapsedPreview = computed(() => {
    const v = valueNode.value;
    if (!v) return '';
    return v.head ? `${v.head} ${oneLine({ ld: v.node })}` : oneLine({ ld: v.node });
});

// Copies build JSON or PHP here from the tree, not from what PHP rendered.
const deleteDump = (id: string | null, format: 'json' | 'php' = 'json') => {
    nextTick(() => {
        // Trees copy as JSON or PHP; a string as itself; other types copy what the card shows.
        const v = valueNode.value;
        const plain = v ? toPlain(v.node) : undefined;
        const value = !v
            ? (contentRef.value?.innerText ?? '')
            : format === 'php'
              ? (v.head ? `/* ${v.head} */ ` : '') + toPhp(v.node)
              : typeof plain === 'string'
                ? plain
                : JSON.stringify(plain, null, 2);

        navigator.clipboard.writeText(value).then(() => {
            toast.show(t('toast_copied_to_clipboard'), 'success');
        });
    });
};

const onGlobalClick = () => {
    openOptions.value = false;
};

const addMenuListeners = () => {
    keyTarget().addEventListener('keydown', onKeydown as EventListener);
    window.addEventListener('ld-context-open', onOtherContextOpen as EventListener);
    window.addEventListener('click', onGlobalClick, { capture: true });
};

const removeMenuListeners = () => {
    keyTarget().removeEventListener('keydown', onKeydown as EventListener);
    window.removeEventListener('ld-context-open', onOtherContextOpen as EventListener);
    window.removeEventListener('click', onGlobalClick, { capture: true } as any);
};

watch(openOptions, (value) => (value ? addMenuListeners() : removeMenuListeners()));

onMounted(() => {
    if (
        props.payload.show_badge_count &&
        props.payload.to_screen?.screen_name === 'home' &&
        settingsStore.settings.show_badge_count
    ) {
        window.ipcRenderer.send('badge-icon.increment');
    }
});

watch(
    () => collapseStore.open,
    (value) => {
        open.value = value;
    }
);

const tone = computed(() => {
    const { color } = props.payload;
    const label = props.payload.with_label?.label;

    if (['error', 'emergency'].includes(label) || color === 'red') return 'error';
    if (label === 'info' || color === 'blue') return 'info';
    if (label === 'warning' || color === 'orange') return 'warning';
    if (color === 'green') return 'success';

    return null;
});

const sourceName = computed(
    () =>
        props.payload.ide_handle?.real_path
            ?.split(/[\\/]/)
            .pop()
            ?.replace(/\.php$/, '') || undefined
);

const pauseActive = ref(false);

const DOT = { error: 'bg-error', info: 'bg-info', warning: 'bg-warning', success: 'bg-success' };

const TAG = { error: 'text-error', info: 'text-info', warning: 'text-warning', success: 'text-success' };

const TAG_BG = { error: 'bg-error/10', info: 'bg-info/10', warning: 'bg-warning/10', success: 'bg-success/10' };

const getLabel = computed(() => {
    if (
        props.payload.with_label &&
        Object.values(props.payload.with_label).length > 0 &&
        props.payload.with_label.label !== ''
    ) {
        return props.payload.with_label.label;
    }

    return props.payload.type;
});

const titleContent = computed(() => {
    if (props.payload.type === 'model' && props.payload.model?.className) {
        const className = props.payload.model.className;
        const attributes = props.payload.model.attributes?.[0] || '';
        const cleanAttributes = attributes
            .replace(/<[^>]*>?/gm, '')
            .replace(/\s+/g, ' ')
            .trim();

        return `${className} <span class="opacity-50 font-normal ml-2">${cleanAttributes.substring(0, 150)}</span>`;
    }

    if (props.payload.type === 'dump') {
        const dump = props.payload.dump?.dump;
        const type = props.payload.dump?.variable_type;

        if (type === 'string' && dump) {
            // Remove simple HTML tags and clean up for preview
            return dump.replace(/<[^>]*>?/gm, '').substring(0, 100);
        }
        return type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Object';
    }

    return getLabel.value;
});

const decrementBadgeCount = () => {
    if (shouldDisplayBadge.value) {
        window.ipcRenderer.send('badge-icon.decrement');

        payloadStore.updatePayload(props.payload, 'show_badge_count', () => false);
        return;
    }
};

const shouldDisplayBadge = computed(() => {
    return (
        props.payload.show_badge_count &&
        props.payload.to_screen?.screen_name === 'home' &&
        settingsStore.settings.show_badge_count
    );
});

const hasContext = computed(() => {
    if (props.payload.context?.context) {
        return Object.keys(props.payload.context.context).length > 0;
    }

    if (props.payload.extra && props.payload.extra.context) {
        return Object.keys(props.payload.extra.context).length > 0;
    }

    return false;
});

const getContextPayload = computed(() => {
    if (props.payload.context?.context) {
        return props.payload.context.context;
    }

    if (props.payload.extra && props.payload.extra.context) {
        return props.payload.extra.context;
    }

    return {};
});

const shouldDisplayContext = computed(() => {
    return hasContext.value;
});

onUnmounted(() => {
    if (openOptions.value) removeMenuListeners();
});
</script>
<template>
    <div :id="`ld-anchor-${payload.id}`">
        <div
            @mouseenter="decrementBadgeCount"
            :class="isCleanDump ? ['px-4 py-3', pauseActive && 'bg-primary/[0.06]'] : 'pl-10 pr-4 pt-2 pb-1'"
            data-ld-part="dump"
            :data-ld-kind="payload.type"
            :data-ld-tone="tone ?? undefined"
            :data-ld-source="sourceName"
            :data-ld-selected="isSelected || undefined"
            :data-ld-clean="isCleanDump || undefined"
            :data-ld-burst="
                isCleanDump && burstRole && burstRole !== 'single'
                    ? burstCollapsed
                        ? 'collapsed'
                        : burstRole
                    : undefined
            "
            class="relative group/item"
            @contextmenu.prevent="onContextMenu($event)"
            @click="
                openOptions = false;
                select();
            "
        >
            <PauseIcon
                v-if="!isCleanDump && pauseActive"
                aria-hidden="true"
                class="absolute left-3.5 top-[0.625rem] size-3.5 text-warning animate-pulse"
            />
            <span
                v-else-if="!isCleanDump && tone"
                aria-hidden="true"
                class="absolute left-4 top-[0.8125rem] size-[0.5625rem] rounded-full"
                :class="DOT[tone]"
            ></span>
            <span
                v-if="isCleanDump && (pauseActive || tone)"
                aria-hidden="true"
                class="absolute left-4 top-3 z-[1] w-4 h-5 flex items-center justify-center"
            >
                <PauseIcon
                    v-if="pauseActive"
                    class="size-3.5 text-primary animate-pulse"
                />
                <span
                    v-else
                    class="size-2 rounded-full"
                    :class="DOT[tone!]"
                ></span>
            </span>

            <div
                data-ld-part="dump-header"
                class="collapse-title p-0! min-h-0! flex flex-col cursor-default"
                :class="isCleanDump ? 'gap-2' : 'gap-1.5'"
            >
                <div
                    data-ld-part="dump-meta"
                    :data-ld-source="sourceName"
                    class="flex items-center gap-2 min-w-0 text-base-content/50"
                    :class="
                        isCleanDump
                            ? 'order-last pl-6 pr-0 text-xs min-h-[1.375rem]'
                            : nativeSkin && open
                              ? 'pr-0 text-xs'
                              : 'pr-24 text-xs'
                    "
                >
                    <span
                        v-if="!isCleanDump && !settingsStore.settings.grouped_by_time"
                        class="shrink-0 font-medium tabular-nums text-base-content/55"
                        >{{ dayjs(payload.date_time).format('HH:mm:ss') }}</span
                    >
                    <span
                        v-if="payload.truncated"
                        data-ld-part="dump-truncated"
                        class="shrink-0 px-1.5 rounded bg-warning/15 text-warning text-ld-2xs font-medium uppercase tracking-wide"
                        >truncated</span
                    >
                    <RepeatBadge
                        v-if="!isCleanDump"
                        :repeat="payload.repeat"
                    />
                    <DumpLink
                        v-if="payload.ide_handle?.real_path"
                        :ide-handler="payload.ide_handle"
                        :truncate="true"
                        :line-only="fileInHeader"
                        class="hover:text-primary"
                        :class="[
                            isCleanDump
                                ? 'font-sans text-base-content/70 underline decoration-base-content/20 underline-offset-[3px]'
                                : '',
                            !open && collapsedPreview ? 'shrink-0 max-w-[14rem]' : 'min-w-0'
                        ]"
                    />
                    <span
                        v-if="getLabel !== payload.type && !(isCleanDump && open)"
                        class="min-w-0 truncate font-mono font-semibold"
                        :title="getLabel"
                        :class="tone ? TAG[tone] : 'text-base-content/75'"
                        >{{ getLabel }}</span
                    >
                    <span
                        v-if="isCleanDump && !open && payload.type === 'dump' && dumpVar"
                        class="min-w-0 truncate font-mono text-base-content/45"
                        :title="dumpVar"
                        >{{ dumpVar }}</span
                    >
                    <span
                        v-if="!open && collapsedPreview"
                        data-ld-part="dump-collapsed-preview"
                        class="min-w-0 flex-1 truncate font-mono"
                        :class="isCleanDump ? '-order-1 text-base-content/70' : 'text-base-content/40'"
                        >{{ collapsedPreview }}</span
                    >
                    <span
                        v-if="isCleanDump"
                        class="ld-mac-meta-tail ml-auto flex shrink-0 items-center gap-2"
                        @click.stop
                    >
                        <button
                            v-if="burstRole === 'first' && (burstCount ?? 0) > 1"
                            type="button"
                            class="inline-flex items-center gap-1 h-[1.125rem] px-1.5 rounded-full font-mono text-ld-2xs tabular-nums transition-colors cursor-pointer"
                            :class="
                                burstCollapsed
                                    ? 'bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25'
                                    : 'bg-base-content/[0.06] text-base-content/50 hover:bg-base-content/12 hover:text-base-content/85'
                            "
                            :title="
                                burstCollapsed
                                    ? `Show ${(burstCount ?? 1) - 1} more dumps from the same second`
                                    : `${burstCount} dumps in the same second — click to collapse`
                            "
                            @click="emit('toggle-burst')"
                        >
                            <span>{{ burstCollapsed ? `+${(burstCount ?? 1) - 1}` : `×${burstCount}` }}</span>
                        </button>
                        <RepeatBadge :repeat="payload.repeat" />
                        <span
                            class="ld-mac-meta-time font-sans tabular-nums text-ld-xs"
                            :class="[
                                burstRole === 'middle' || burstRole === 'last'
                                    ? 'text-base-content/35'
                                    : 'text-base-content/60',
                                !pauseActive && 'group-hover/item:hidden group-focus-within/item:hidden'
                            ]"
                            :title="dayjs(payload.date_time).format('YYYY-MM-DD HH:mm:ss.SSS')"
                            >{{ dayjs(payload.date_time).format('HH:mm:ss') }}</span
                        >
                        <span
                            v-if="!pauseActive"
                            data-ld-part="dump-actions"
                            class="ld-mac-meta-actions group/actions items-center gap-0.5 hidden group-hover/item:inline-flex group-focus-within/item:inline-flex"
                        >
                            <button
                                type="button"
                                :aria-label="$t('copy')"
                                :title="valueNode ? $t('copy_hint') : $t('copy')"
                                class="inline-flex items-center h-[1.375rem] px-2 rounded-ld-sm text-ld-xs font-sans font-medium text-base-content/70 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                                @click="deleteDump(payload.id, $event.shiftKey ? 'php' : 'json')"
                            >
                                {{ $t('copy') }}
                            </button>
                            <button
                                v-if="!isViewer"
                                type="button"
                                :aria-label="isSaved || inSavedWindow ? $t('remove_from_saved') : $t('save_dump')"
                                :title="isSaved || inSavedWindow ? $t('remove_from_saved') : $t('save_dump')"
                                class="inline-flex items-center h-[1.375rem] px-2 rounded-ld-sm text-ld-xs font-sans font-medium cursor-pointer transition-colors"
                                :class="
                                    isSaved
                                        ? 'text-primary hover:bg-primary/15'
                                        : 'text-base-content/70 hover:bg-base-content/10 hover:text-base-content'
                                "
                                @click="isSaved || inSavedWindow ? onRemoveFromSaved() : onSaveDump()"
                            >
                                {{ isSaved ? 'Saved' : 'Save' }}
                            </button>
                            <button
                                type="button"
                                :aria-label="open ? $t('collapse_dump') : $t('expand_dump')"
                                :title="open ? $t('collapse_dump') : $t('expand_dump')"
                                :aria-expanded="open"
                                class="grid place-items-center size-[1.375rem] rounded-ld-sm text-base-content/60 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                                @click="open = !open"
                            >
                                <ChevronDownIcon
                                    class="size-3 transition-transform"
                                    :class="{ '-rotate-90': !open }"
                                />
                            </button>
                            <button
                                v-if="!inSavedWindow && !isViewer"
                                type="button"
                                data-ld-part="dump-delete"
                                :aria-label="$t('delete')"
                                :title="$t('delete')"
                                class="grid place-items-center size-[1.375rem] rounded-ld-sm text-base-content/60 hover:bg-error/10 hover:text-error cursor-pointer transition-colors"
                                @click="removeDump()"
                            >
                                <TrashIcon class="size-3" />
                            </button>
                        </span>
                    </span>
                    <span
                        v-else-if="nativeSkin && open"
                        class="ld-mac-meta-tail ml-auto flex shrink-0 items-center gap-2 transition-opacity group-hover/item:opacity-0"
                    >
                        <span
                            v-if="settingsStore.settings.grouped_by_time"
                            class="ld-mac-meta-time tabular-nums text-ld-xs text-base-content/45"
                            :title="dayjs(payload.date_time).format('YYYY-MM-DD HH:mm:ss')"
                            >{{
                                appPlatform === 'win32'
                                    ? regionClock(dayjs(payload.date_time))
                                    : dayjs(payload.date_time).format('HH:mm')
                            }}</span
                        >
                        <span
                            v-if="payload.dump?.variable_type"
                            data-ld-part="dump-type"
                            class="ld-mac-meta-type text-ld-2xs uppercase tracking-wide text-base-content/45"
                            >{{ payload.dump.variable_type }}</span
                        >
                    </span>
                </div>

                <div
                    v-if="isCleanDump && open && (getLabel !== payload.type || (payload.type === 'dump' && dumpVar))"
                    data-ld-part="dump-tags"
                    class="pl-6 flex flex-wrap gap-1.5"
                >
                    <span
                        v-if="getLabel !== payload.type"
                        class="max-w-full truncate px-2 rounded-full text-ld-2xs leading-[18px] font-medium"
                        :class="tone ? [TAG[tone], TAG_BG[tone]] : 'bg-base-content/[0.06] text-base-content/70'"
                        :title="getLabel"
                        >{{ getLabel }}</span
                    >
                    <span
                        v-if="payload.type === 'dump' && dumpVar"
                        class="max-w-full truncate px-2 rounded-full text-ld-2xs leading-[18px] font-mono bg-base-content/[0.06] text-base-content/70"
                        :title="dumpVar"
                        >{{ dumpVar }}</span
                    >
                </div>

                <div
                    ref="contentRef"
                    data-ld-part="dump-body"
                    v-show="open"
                    class="ld-dump-card flex flex-col gap-1.5 min-w-0 overflow-hidden"
                    :class="
                        isCleanDump
                            ? 'pl-6 pt-0 pb-0 bg-transparent rounded-none'
                            : 'px-3 py-2.5 rounded-lg bg-base-content/[0.03] group-hover/item:bg-base-content/[0.05] transition-colors'
                    "
                >
                    <!-- Model: ClassName + Raw Attributes HTML -->
                    <DumpModel
                        v-if="payload.type === 'model' && payload.model"
                        :payload="payload"
                    />

                    <!-- Grouped Dump: multiple vars with individual IDE links -->
                    <DumpGrouped
                        v-else-if="payload.type === 'dump_group' && payload.dump_group"
                        :payload="payload"
                    />

                    <!-- Dump: Raw Content HTML -->
                    <div v-else-if="payload.type === 'dump' && payload.dump">
                        <div
                            v-if="
                                !isCleanDump && (dumpVar || (!nativeSkin && payload.dump.variable_type !== undefined))
                            "
                            class="flex items-center gap-1.5 mb-2"
                        >
                            <span
                                v-if="dumpVar"
                                class="ld-dump-arg min-w-0 truncate font-mono text-[0.78rem] font-semibold text-base-content/70"
                                :title="dumpVar"
                                >{{ dumpVar }}</span
                            >
                            <span
                                v-if="!nativeSkin && payload.dump.variable_type !== undefined"
                                class="font-mono text-[0.65rem] bg-base-300/60 text-base-content/55 px-1.5 py-px rounded"
                                >{{ payload.dump.variable_type }}</span
                            >
                        </div>
                        <DumpDump :payload="payload" />
                    </div>

                    <!-- Table -->
                    <DumpTable
                        v-else-if="payload.type === 'table' && payload.table"
                        :payload="payload"
                    />

                    <!-- HTML -->
                    <DumpHTML
                        v-else-if="payload.type === 'html'"
                        :payload="payload"
                    />

                    <!-- Time Track -->
                    <DumpTimeTrack
                        v-else-if="payload.type === 'time_track' && payload.time_track"
                        :payload="payload"
                    />

                    <!-- ds()->pause(): Continue releases the PHP side -->
                    <DumpPause
                        v-else-if="payload.type === 'pause' && payload.pause"
                        :payload="payload"
                        @active="pauseActive = $event"
                    />

                    <!-- JSON -->
                    <DumpJson
                        v-else-if="payload.type === 'json' && payload.json"
                        :payload="payload"
                    />

                    <!-- Validate JSON -->
                    <DumpIsJson
                        v-else-if="payload.validate_json"
                        :payload="payload"
                    />

                    <!-- Mailable -->
                    <DumpMailable
                        v-else-if="payload.type === 'mailable' && payload.mailable"
                        :payload="payload"
                    />

                    <!-- Individual Query -->
                    <div
                        v-else-if="payload.type === 'query'"
                        @click.stop
                        class="w-full"
                    >
                        <DumpQuery :query="payload.query" />
                    </div>

                    <!-- Others -->
                    <div
                        v-else
                        class="font-bold text-sm truncate"
                    >
                        {{ titleContent }}
                    </div>

                    <!-- ds()->contains(): result shown under the dump it checked -->
                    <DumpContains :payload="payload" />
                </div>
            </div>

            <div
                v-if="!isCleanDump"
                data-ld-part="dump-actions"
                class="group/actions absolute top-1 right-4 z-10 flex gap-0.5 p-0.5 rounded-md transition-[opacity,background-color] group-hover/item:opacity-100 focus-within:opacity-100 group-hover/item:bg-base-200 focus-within:bg-base-200"
                :class="open ? 'opacity-0 bg-base-200 ld-on-surface' : 'opacity-100'"
                @click.stop
            >
                <button
                    type="button"
                    :aria-label="open ? $t('collapse_dump') : $t('expand_dump')"
                    :title="open ? $t('collapse_dump') : $t('expand_dump')"
                    :aria-expanded="open"
                    class="grid place-items-center size-5 rounded text-base-content/55 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    @click="open = !open"
                >
                    <ChevronDownIcon
                        class="size-3.5 transition-transform"
                        :class="{ '-rotate-90': !open }"
                    />
                </button>
                <button
                    type="button"
                    :aria-label="$t('copy')"
                    :title="valueNode ? $t('copy_hint') : $t('copy')"
                    class="grid place-items-center size-5 rounded text-base-content/55 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :class="quietWhenCollapsed"
                    @click="deleteDump(payload.id, $event.shiftKey ? 'php' : 'json')"
                >
                    <ClipboardIcon class="size-3.5" />
                </button>
                <button
                    v-if="!isViewer"
                    type="button"
                    :aria-label="isSaved || inSavedWindow ? $t('remove_from_saved') : $t('save_dump')"
                    :title="isSaved || inSavedWindow ? $t('remove_from_saved') : $t('save_dump')"
                    class="grid place-items-center size-5 rounded hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :class="isSaved ? 'text-primary' : ['text-base-content/55', quietWhenCollapsed]"
                    @click="isSaved || inSavedWindow ? onRemoveFromSaved() : onSaveDump()"
                >
                    <BookmarkIcon class="size-3.5" />
                </button>
                <button
                    v-if="!inSavedWindow && !isViewer"
                    type="button"
                    data-ld-part="dump-delete"
                    :aria-label="$t('delete')"
                    :title="$t('delete')"
                    class="ml-1.5 grid place-items-center size-5 rounded text-base-content/55 hover:bg-error/10 hover:text-error cursor-pointer"
                    :class="quietWhenCollapsed"
                    @click="removeDump()"
                >
                    <TrashIcon class="size-3.5" />
                </button>
            </div>

            <div
                v-show="open"
                class="collapse-content p-0!"
            >
                <div
                    class="relative"
                    :class="{ 'w-full': payload.type === 'table' }"
                    ref="wrapperRef"
                >
                    <div
                        v-if="showContext && hasContext && shouldDisplayContext"
                        class="mt-3 flex justify-center flex-col text-xs! space-y-3 bg-base-200 p-4 rounded-md"
                    >
                        <div class="text-center uppercase opacity-80 select-none">Context</div>

                        <VueJsonPretty
                            :show-icon="false"
                            :show-length="true"
                            :show-line="false"
                            :data="getContextPayload"
                            :show-double-quotes="true"
                            class="text-sm!"
                            :deep="4"
                        />
                    </div>

                    <!-- Context menu -->
                    <teleport
                        defer
                        to="#context-menu-portal"
                    >
                        <div
                            v-if="openOptions && payload.type !== 'table'"
                            class="fixed z-[99999] bg-base-200 text-base-content rounded-md shadow-lg border border-base-content/10"
                            :style="{ left: menuX + 'px', top: menuY + 'px' }"
                            @click.stop
                        >
                            <ul class="menu menu-compact p-1 text-xs min-w-38">
                                <li>
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            deleteDump(payload.id);
                                            openOptions = false;
                                        "
                                    >
                                        {{ $t('copy') }}
                                        <ClipboardIcon class="w-4 inline-block" />
                                    </button>
                                </li>
                                <li v-if="valueNode">
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            deleteDump(payload.id, 'php');
                                            openOptions = false;
                                        "
                                    >
                                        {{ $t('copy_as_php') }}
                                        <ClipboardIcon class="w-4 inline-block" />
                                    </button>
                                </li>
                                <li v-if="inSavedWindow">
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            onRemoveFromSaved();
                                            openOptions = false;
                                        "
                                    >
                                        {{ $t('remove_from_saved') }}
                                        <BookmarkIcon class="w-4 inline-block" />
                                    </button>
                                </li>
                                <li v-else-if="!isViewer">
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            isSaved
                                                ? (onRemoveFromSaved(), (openOptions = false))
                                                : (onSaveDump(), (openOptions = false))
                                        "
                                    >
                                        {{ isSaved ? $t('remove_from_saved') : $t('save_dump') }}
                                        <BookmarkIcon class="w-4 inline-block" />
                                    </button>
                                </li>
                                <li v-if="!inSavedWindow && !isViewer">
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            removeDump();
                                            openOptions = false;
                                        "
                                    >
                                        {{ $t('delete') }}
                                        <TrashIcon class="w-4 inline-block" />
                                    </button>
                                </li>
                            </ul>
                        </div>
                    </teleport>
                </div>
            </div>
        </div>
    </div>
</template>
<style>
@reference "../../renderer/styles.css";

.card {
    display: grid !important;
}

.vjs-carets {
    @apply opacity-60 pr-1 top-2;
}

.vjs-tree-brackets {
    @apply opacity-60!;
}

.vjs-indent-unit {
    @apply w-6!;
}

.vjs-tree {
    @apply text-xs!;
}

.vjs-key {
    @apply text-xs!;
}

.vjs-value-string {
    @apply text-primary! text-xs!;
}

.vjs-comment {
    @apply text-xs!;
}
</style>
