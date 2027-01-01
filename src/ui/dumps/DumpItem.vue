<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import RepeatBadge from '@ui/repeats/RepeatBadge.vue';
import { keyTarget } from '@ui/utils/keyTarget';
import { varLabel } from '@ui/utils/helpers';
import { LIT, isScopeDump } from '@ui/utils/scopeVars';
import DumpJson from '@ui/dumps/DumpJson.vue';
import DumpModel from '@ui/dumps/DumpModel.vue';
import DumpTable from '@ui/dumps/DumpTable.vue';
import DumpHTML from '@ui/dumps/DumpHTML.vue';
import DumpTimeTrack from '@ui/dumps/DumpTimeTrack.vue';
import DumpPause from '@ui/dumps/DumpPause.vue';
import DumpTrace from '@ui/dumps/DumpTrace.vue';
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
import { TrashIcon, ClipboardIcon, BookmarkIcon, ChevronDownIcon } from '@heroicons/vue/24/outline';
import { PauseIcon } from '@heroicons/vue/20/solid';
import { usePayloadStore } from '@ui/stores/payload';
import VueJsonPretty from 'vue-json-pretty';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';
import { isDumpTree, oneLine, toPhp, toPlain, type Node } from '@ui/utils/dumpTree';
import { appPlatform, isViewer } from '../../shared/platform';
import { relativeFramePath } from '@ui/utils/codeSnippet';
import { traceLines } from '../../shared/trace-lines';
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

const savedStore = useSavedDumpsStore();
const isSaved = computed(() => savedStore.exists(props.payload.id));
const windowScreen = new URLSearchParams(window.location.search).get('screen');
const inSavedWindow = windowScreen === 'saved';
const canDelete = !inSavedWindow && !isViewer;

// Screen windows only show a copy; the main window owns the dumps (and mirrors removals to a live).
const removeDump = () => {
    if (windowScreen && windowScreen !== 'default') {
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
    if (inSavedWindow) {
        window.ipcRenderer.send('saved-dumps:remove', { id: props.payload.id });
        toast.show(t('toast_removed_successfully'), 'success');
        return;
    }

    savedStore.remove(props.payload.id);
    toast.show(t('toast_removed_successfully'), 'success');
};

const wrapperRef = ref<HTMLElement | null>(null);
const contentRef = ref<HTMLElement | null>(null);

const copyAction = () => ({
    'aria-label': t('copy'),
    title: valueNode.value ? t('copy_hint') : t('copy'),
    onClick: (event: MouseEvent) => copyDump(event.shiftKey ? 'php' : 'json')
});
const saveAction = () => {
    const saved = isSaved.value || inSavedWindow;
    const label = saved ? t('remove_from_saved') : t('save_dump');
    return { 'aria-label': label, title: label, onClick: saved ? onRemoveFromSaved : onSaveDump };
};
const toggleAction = () => {
    const label = open.value ? t('collapse_dump') : t('expand_dump');
    return {
        'aria-label': label,
        title: label,
        'aria-expanded': open.value,
        onClick: () => (open.value = !open.value)
    };
};
const deleteAction = () => ({
    'data-ld-part': 'dump-delete',
    'aria-label': t('delete'),
    title: t('delete'),
    onClick: removeDump
});

const menuActions = () => {
    const save = saveAction();
    return [
        { id: 'copy', label: t('copy'), icon: ClipboardIcon, accelerator: 'Ctrl+C', run: () => copyDump() },
        ...(valueNode.value
            ? [{ id: 'php', label: t('copy_as_php'), icon: ClipboardIcon, run: () => copyDump('php') }]
            : []),
        ...(inSavedWindow || !isViewer
            ? [{ id: 'save', label: save.title, icon: BookmarkIcon, run: save.onClick }]
            : []),
        ...(canDelete
            ? [{ id: 'delete', label: t('delete'), icon: TrashIcon, accelerator: 'Delete', run: removeDump }]
            : [])
    ];
};
const nativeContextMenu = async () => {
    select();
    const actions = menuActions();
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        items: actions.flatMap(({ id, label, accelerator }) => [
            ...(id === 'delete' ? [{ separator: true }] : []),
            { id, label, accelerator }
        ])
    });
    actions.find((action) => action.id === picked)?.run();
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
    showTime?: boolean;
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
const dumpVar = computed(() => {
    const { type, dump, model, json } = props.payload;
    if (isScopeDump(props.payload)) return t('trace.scope');
    return varLabel({ dump, model, json }[type as 'dump']?.variable_name);
});
const pointed = ref<string | null>(null);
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
    else if (cmd === 'copy') copyDump();
    else if (cmd === 'delete' && canDelete) removeDump();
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
const copyDump = (format: 'json' | 'php' = 'json') => {
    nextTick(() => {
        // Trees copy as JSON or PHP; a string as itself; other types copy what the card shows.
        const v = valueNode.value;
        const plain = v ? toPlain(v.node) : undefined;
        const value = !v
            ? props.payload.type === 'trace'
                ? traceLines(props.payload.code_snippet, (file) =>
                      relativeFramePath(file, props.payload.application_path)
                  ).join('\n')
                : (contentRef.value?.innerText ?? '')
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

const TONE_DOT = { error: 'bg-error', info: 'bg-info', warning: 'bg-warning', success: 'bg-success' };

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

const markAsRead = () => {
    if (shouldDisplayBadge.value) payloadStore.updatePayload(props.payload, 'show_badge_count', () => false);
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

onUnmounted(() => {
    if (openOptions.value) removeMenuListeners();
});
</script>
<template>
    <div :id="`ld-anchor-${payload.id}`">
        <div
            @mouseenter="markAsRead"
            :class="isCleanDump ? ['px-4 py-3', pauseActive && 'bg-primary/[0.06]'] : 'px-4 pt-2 pb-1'"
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
                v-if="pauseActive"
                aria-hidden="true"
                class="absolute left-0.5 z-[1] size-3 animate-pulse"
                :class="isCleanDump ? 'top-4 text-primary' : 'top-[0.6875rem] text-warning'"
            />
            <span
                v-else-if="tone"
                data-ld-part="dump-tone"
                aria-hidden="true"
                class="absolute left-[5px] size-1.5 rounded-full"
                :class="[TONE_DOT[tone], isCleanDump ? 'top-[1.125rem]' : 'top-3.5']"
            ></span>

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
                            ? 'order-last text-xs min-h-[1.375rem]'
                            : nativeSkin && open
                              ? 'pr-0 text-xs'
                              : 'pr-24 text-xs'
                    "
                >
                    <span
                        v-if="!isCleanDump && showTime"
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
                        v-if="isCleanDump && !open && dumpVar"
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
                                v-bind="copyAction()"
                                class="inline-flex items-center h-[1.375rem] px-2 rounded-ld-sm text-ld-xs font-sans font-medium text-base-content/70 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                            >
                                {{ $t('copy') }}
                            </button>
                            <button
                                v-if="!isViewer"
                                type="button"
                                v-bind="saveAction()"
                                class="inline-flex items-center h-[1.375rem] px-2 rounded-ld-sm text-ld-xs font-sans font-medium cursor-pointer transition-colors"
                                :class="
                                    isSaved
                                        ? 'text-primary hover:bg-primary/15'
                                        : 'text-base-content/70 hover:bg-base-content/10 hover:text-base-content'
                                "
                            >
                                {{ isSaved ? 'Saved' : 'Save' }}
                            </button>
                            <button
                                type="button"
                                v-bind="toggleAction()"
                                class="grid place-items-center size-[1.375rem] rounded-ld-sm text-base-content/60 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                            >
                                <ChevronDownIcon
                                    class="size-3 transition-transform"
                                    :class="{ '-rotate-90': !open }"
                                />
                            </button>
                            <button
                                v-if="canDelete"
                                type="button"
                                v-bind="deleteAction()"
                                class="grid place-items-center size-[1.375rem] rounded-ld-sm text-base-content/60 hover:bg-error/10 hover:text-error cursor-pointer transition-colors"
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
                            v-if="!showTime"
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
                    v-if="isCleanDump && open && (getLabel !== payload.type || dumpVar)"
                    data-ld-part="dump-tags"
                    class="flex flex-wrap gap-1.5"
                >
                    <span
                        v-if="getLabel !== payload.type"
                        class="max-w-full truncate px-2 rounded-full text-ld-2xs leading-[18px] font-medium"
                        :class="tone ? [TAG[tone], TAG_BG[tone]] : 'bg-base-content/[0.06] text-base-content/70'"
                        :title="getLabel"
                        >{{ getLabel }}</span
                    >
                    <span
                        v-if="dumpVar"
                        class="max-w-full truncate px-2 rounded-full text-ld-2xs leading-[18px] font-mono bg-base-content/[0.06] text-base-content/70"
                        :class="LIT"
                        :data-lit="pointed === dumpVar || undefined"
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
                            ? 'bg-transparent rounded-none'
                            : 'px-3 py-2.5 rounded-lg bg-base-content/[0.03] group-hover/item:bg-base-content/[0.05] transition-colors'
                    "
                >
                    <span
                        v-if="!isCleanDump && dumpVar && payload.type !== 'dump'"
                        class="ld-dump-arg max-w-full self-start truncate font-mono text-[0.78rem] font-semibold text-base-content/70"
                        :class="LIT"
                        :data-lit="pointed === dumpVar || undefined"
                        :title="dumpVar"
                        >{{ dumpVar }}</span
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
                        :pointed="pointed"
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
                                :class="LIT"
                                :data-lit="pointed === dumpVar || undefined"
                                :title="dumpVar"
                                >{{ dumpVar }}</span
                            >
                            <span
                                v-if="!nativeSkin && payload.dump.variable_type !== undefined"
                                class="font-mono text-[0.65rem] bg-base-300/60 text-base-content/55 px-1.5 py-px rounded"
                                >{{ payload.dump.variable_type }}</span
                            >
                        </div>
                        <DumpDump
                            :payload="payload"
                            :pointed="pointed"
                        />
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
                        v-else-if="payload.type !== 'trace'"
                        class="font-bold text-sm truncate"
                    >
                        {{ titleContent }}
                    </div>

                    <!-- ds()->contains(): result shown under the dump it checked -->
                    <DumpContains :payload="payload" />

                    <DumpTrace
                        v-if="payload.code_snippet?.length"
                        v-model:pointed="pointed"
                        :payload="payload"
                    />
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
                    v-bind="toggleAction()"
                    class="grid place-items-center size-5 rounded text-base-content/55 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                >
                    <ChevronDownIcon
                        class="size-3.5 transition-transform"
                        :class="{ '-rotate-90': !open }"
                    />
                </button>
                <button
                    type="button"
                    v-bind="copyAction()"
                    class="grid place-items-center size-5 rounded text-base-content/55 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :class="quietWhenCollapsed"
                >
                    <ClipboardIcon class="size-3.5" />
                </button>
                <button
                    v-if="!isViewer"
                    type="button"
                    v-bind="saveAction()"
                    class="grid place-items-center size-5 rounded hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :class="isSaved ? 'text-primary' : ['text-base-content/55', quietWhenCollapsed]"
                >
                    <BookmarkIcon class="size-3.5" />
                </button>
                <button
                    v-if="canDelete"
                    type="button"
                    v-bind="deleteAction()"
                    class="ml-1.5 grid place-items-center size-5 rounded text-base-content/55 hover:bg-error/10 hover:text-error cursor-pointer"
                    :class="quietWhenCollapsed"
                >
                    <TrashIcon class="size-3.5" />
                </button>
            </div>

            <div v-show="open">
                <div
                    class="relative"
                    :class="{ 'w-full': payload.type === 'table' }"
                    ref="wrapperRef"
                >
                    <div
                        v-if="hasContext"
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
                                <li
                                    v-for="action in menuActions()"
                                    :key="action.id"
                                >
                                    <button
                                        class="hover:bg-base-300 rounded flex justify-between items-center"
                                        @click.stop="
                                            action.run();
                                            openOptions = false;
                                        "
                                    >
                                        {{ action.label }}
                                        <component
                                            :is="action.icon"
                                            class="w-4 inline-block"
                                        />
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
