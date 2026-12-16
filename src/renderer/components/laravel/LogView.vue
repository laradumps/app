<script setup lang="ts">
import { isViewer } from '../../../shared/platform';
import { computed, ref, watch, nextTick, onMounted } from 'vue';
import dayjs from 'dayjs';
import {
    PlayIcon,
    ClipboardDocumentIcon,
    CheckIcon,
    ChevronDownIcon,
    ArrowPathIcon,
    FolderOpenIcon,
    ExclamationTriangleIcon,
    DocumentMinusIcon,
    EllipsisHorizontalIcon
} from '@heroicons/vue/24/outline';

import { Log, useLogStore } from '@/store/logs';
import { useTailLogStore, DiscoveredLogFile } from '@/store/tail-log';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import PauseBanner from '@/components/common/PauseBanner.vue';
import MenuRow from '@/components/navbar/MenuRow.vue';
import { useColorStore } from '@ui/stores/colors';
import ThemeBuddyGroups from '@/components/theme/ThemeBuddyGroups.vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useScreenStore } from '@/store/screen';
import { useRowExpand } from '@ui/composables/useRowExpand';
import EmptyHero from '@/components/app/EmptyHero.vue';
import ListTail from '@/components/app/ListTail.vue';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import IconPause from '@/components/Icons/IconPause.vue';
import { usePauseLogsStore } from '@/store/pauses';
import DumpQuery from '@ui/dumps/DumpQuery.vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import RepeatBadge from '@ui/repeats/RepeatBadge.vue';
import RepeatOccurrences from '@ui/repeats/RepeatOccurrences.vue';
import CodeSnippetPanel from '@/components/laravel/CodeSnippet.vue';
import { copyLogToMarkdown } from '@/utils/logToMarkdown';
import { isDumpTree } from '@ui/utils/dumpTree';
import { matchesLogSearch } from '@ui/utils/searchMatchers';
import { levelClasses, levelBucket, LEVEL_BUCKETS, type LevelBucket } from '@ui/utils/logLevel';
import { useSettingsStore } from '@ui/stores/settings';
import { useCurrentProject } from '@ui/stores/current-project';
import { useConfirm } from '@/composables/useConfirm';
import { useI18n } from 'vue-i18n';

const logStore = useLogStore();
const tailLogStore = useTailLogStore();
const colorStore = useColorStore();
const globalSearchStore = useGlobalSearchStore();
const pauseLogsStore = usePauseLogsStore();
const settingsStore = useSettingsStore();
const currentProjectStore = useCurrentProject();
const confirmAction = useConfirm();
const { t } = useI18n();

const props = defineProps<{
    items?: Record<string, Log>;
    inScreenWindow: boolean;
    yamlConfig?: Record<string, any>;
    hideHeader?: boolean;
}>();

const isTail = computed({
    get: () => !props.inScreenWindow && Boolean(settingsStore.settings?.tail_log_enabled),
    set: (tail: boolean) => {
        if (!settingsStore.settings || tail === isTail.value) return;
        settingsStore.settings.tail_log_enabled = tail;
        settingsStore.update();
    }
});
const store = computed(() => (isTail.value ? tailLogStore : logStore));

const expandedLogId = ref<string | null>(null);
const { isOpen, toggle: toggleLogExpand, onRowKeydown } = useRowExpand(expandedLogId);
const levelFilter = ref<LevelBucket | null>(null);
const copiedLogId = ref<string | null>(null);
const detailTab = ref<Record<string, 'context' | 'request'>>({});
const activeDetailTab = (log: Log): 'context' | 'request' => {
    const saved = detailTab.value[log.log_id];
    if (saved) return saved;
    if (contextOf(log)) return 'context';
    if (hasRequest(log)) return 'request';
    return 'context';
};
const setDetailTab = (id: string, tab: 'context' | 'request') => {
    detailTab.value[id] = tab;
};

const sourceLogs = computed<Record<string, Log>>(() => {
    if (props.inScreenWindow) return props.items || {};
    return isTail.value ? tailLogStore.entries : logStore.logs;
});

const totalLogs = computed(() => Object.keys(sourceLogs.value).length);

const bucketCounts = computed(() =>
    Object.values(sourceLogs.value).reduce(
        (acc, log) => {
            acc[levelBucket(log.level)]++;
            return acc;
        },
        { error: 0, warning: 0, info: 0, debug: 0 } as Record<LevelBucket, number>
    )
);

const { layout } = useThemeLayout();
const screenStore = useScreenStore();

const levelsInSidebar = computed(
    () =>
        layout.value.sidebar === 'buddies' &&
        screenStore.screen === 'logs' &&
        !props.inScreenWindow &&
        !isViewer &&
        !isTail.value
);

const seq = (log: Log) => Number(String(log.log_id).split('_').pop()) || 0;

const logs = computed(() => {
    const term = globalSearchStore.search.toLowerCase();

    return Object.values(sourceLogs.value)
        .filter(
            (log) => !(colorStore.colors.length > 0 && !levelsInSidebar.value) || colorStore.colors.includes(log.color)
        )
        .filter((log) => matchesLogSearch(log, term))
        .filter((log) => levelFilter.value === null || levelBucket(log.level) === levelFilter.value)
        .sort(
            (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime() || seq(b) - seq(a)
        );
});

const visibleLimit = ref(logStore.pageSize);
const listRef = ref<HTMLElement | null>(null);
const visibleLogs = computed(() => logs.value.slice(0, visibleLimit.value));
const hasMore = computed(() => logs.value.length > visibleLimit.value);

const scrollList = (to: 'top' | 'bottom') => {
    const scroller = listRef.value;
    if (!scroller) return;
    scroller.scrollTo({ top: to === 'top' ? 0 : scroller.scrollHeight, behavior: 'smooth' });
};

const loadMore = async () => {
    visibleLimit.value += logStore.pageSize;
    await nextTick();
    scrollList('bottom');
};

const loadNewEntries = async () => {
    store.value.loadIncoming(true);
    visibleLimit.value = logStore.pageSize;
    await nextTick();
    scrollList('top');
};

watch([levelFilter, () => globalSearchStore.search, isTail], () => {
    visibleLimit.value = logStore.pageSize;
});

watch(isTail, () => {
    expandedLogId.value = null;
});

const displayLastLog = computed<boolean>({
    get: () => settingsStore.settings?.display_last_log ?? false,
    set: (val: boolean) => {
        if (!settingsStore.settings) return;
        settingsStore.settings.display_last_log = val;
        settingsStore.update();
        if (!val) expandedLogId.value = null;
    }
});

watch(
    () => store.value.incomingCount,
    (count) => {
        if (count > 0 && displayLastLog.value && !props.inScreenWindow) loadNewEntries();
    },
    { immediate: true }
);

watch(
    logs,
    (newLogs, oldLogs) => {
        const newestLogId = newLogs[0]?.log_id;
        if (newestLogId && displayLastLog.value && newestLogId !== oldLogs?.[0]?.log_id) {
            expandedLogId.value = newestLogId;
        }

        if (expandedLogId.value && !newLogs.some((log) => log.log_id === expandedLogId.value)) {
            expandedLogId.value = null;
        }
    },
    { immediate: true }
);

const handleConfigChanged = (section: string, values: Record<string, boolean>) => {
    const projectPath = currentProjectStore.projectInfo?.path;
    if (!props.yamlConfig || !projectPath) {
        console.warn('Cannot update YAML config: missing yamlConfig or project path');
        return;
    }

    window.ipcRenderer.send('storage.update-section', { path: projectPath, section, values });
};

const yamlLogLevels = computed(() => {
    const logSection = props.yamlConfig?.app?.observers?.logs;
    if (!logSection || typeof logSection !== 'object') return [];

    return Object.entries(logSection)
        .filter(([key]) => key !== 'enabled')
        .map(([key, value]) => ({
            key,
            label: key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '),
            enabled: value === true
        }));
});

const LEVEL_DOT_ORDER = ['bg-error', 'bg-warning', 'bg-info', 'bg-success', 'bg-base-content/40'];
const levelBuddies = computed(() => {
    const counts: Record<string, number> = {};
    for (const log of Object.values(sourceLogs.value)) counts[log.level] = (counts[log.level] || 0) + 1;

    const byDot = new Map<string, typeof yamlLogLevels.value>();
    for (const control of yamlLogLevels.value) {
        const dot = levelClasses(control.key).dot;
        byDot.set(dot, [...(byDot.get(dot) ?? []), control]);
    }

    return [...byDot.entries()]
        .sort(([a], [b]) => LEVEL_DOT_ORDER.indexOf(a) - LEVEL_DOT_ORDER.indexOf(b))
        .map(([dot, controls]) => ({
            id: dot,
            label: controls.map((control) => control.label).join(' · '),
            count: controls.reduce((sum, control) => sum + (counts[control.key] || 0), 0),
            on: controls.some((control) => control.enabled),
            dot
        }));
});
const toggleLevelBuddy = (dot: string) => {
    const controls = yamlLogLevels.value.filter((control) => levelClasses(control.key).dot === dot);
    const observe = !controls.some((control) => control.enabled);
    handleConfigChanged('app.observers.logs', Object.fromEntries(controls.map((control) => [control.key, observe])));
};

const copyToMarkdown = async (log: Log) => {
    try {
        await copyLogToMarkdown(log);
        copiedLogId.value = log.log_id;
        setTimeout(() => (copiedLogId.value = null), 2000);
    } catch (error) {
        console.error('Failed to copy:', error);
    }
};

const clear = () => {
    if (!isTail.value && pauseLogsStore.is_paused) pauseLogsStore.toggle();

    expandedLogId.value = null;
    detailTab.value = {};
    store.value.clear();
    visibleLimit.value = logStore.pageSize;
};

const showOrigin = (log: Log) => {
    const { class_name, line } = log.ide_handle;
    return class_name !== 'empty' && !(class_name === 'unknown' && String(line) === '0');
};

const rawContext = (log: Log): any => (Array.isArray(log.context) ? log.context[0] : log.context);

const isEmptyTree = (context: any) =>
    isDumpTree(context) && context.ld !== null && (context.ld as any).t === 'a' && !(context.ld as any).n;

const contextOf = (log: Log) => {
    const context = rawContext(log);
    return context && !isEmptyTree(context) ? context : null;
};

const canCopy = (log: Log) => Boolean(log.code_snippet?.length) && !isEmptyTree(rawContext(log));

const hasRequest = (log: Log) =>
    Boolean(
        log.requests &&
        ((log.requests as any).headers ||
            (log.requests as any).body ||
            Object.keys((log.requests as any)?.routeContext || {}).length > 0 ||
            (log.queries && log.queries.length > 0))
    );

const fileName = computed(() => tailLogStore.filePath.split(/[\\/]/).pop() || '');

const refreshFiles = () => tailLogStore.refreshFiles(currentProjectStore.projectInfo?.path);

const blurMenu = () => (document.activeElement as HTMLElement)?.blur();

const selectFile = (filePath: string) => {
    blurMenu();
    if (!filePath || filePath === tailLogStore.filePath) return;
    tailLogStore.setMeta({ filePath });
    window.ipcRenderer.send('tail-log:start', { filePath, projectPath: currentProjectStore.projectInfo?.path });
};

const shortDir = (file: DiscoveredLogFile) => {
    const home = currentProjectStore.projectInfo?.path ?? '';
    return home && file.dir.startsWith(home) ? file.dir.slice(home.length).replace(/^[\\/]/, '') || '.' : file.dir;
};

const pickFile = () => {
    window.ipcRenderer.send('tail-log:pick-file');
    blurMenu();
};

const clearFile = async () => {
    if (await confirmAction(t('confirm.empty_log_title'), t('confirm.empty_log_message'))) {
        window.ipcRenderer.send('tail-log:clear-file');
    }
};

onMounted(() => {
    if (isTail.value) refreshFiles();
});

const BUCKET_DOT: Record<LevelBucket, string> = {
    error: 'bg-error',
    warning: 'bg-warning',
    info: 'bg-info',
    debug: 'bg-base-content/35'
};

const BUCKET_BADGE: Record<LevelBucket, string> = {
    error: 'bg-error/14 text-error',
    warning: 'bg-warning/14 text-warning',
    info: 'bg-info/14 text-info',
    debug: 'bg-base-content/[0.05] text-base-content/55 border border-base-content/10'
};

const BUCKET_ROW: Record<LevelBucket, string> = {
    error: 'bg-error/[0.05] hover:bg-error/[0.085]',
    warning: 'bg-warning/[0.045] hover:bg-warning/[0.08]',
    info: 'hover:bg-base-content/[0.025]',
    debug: 'hover:bg-base-content/[0.025]'
};

const BUCKET_OPEN_BORDER: Record<LevelBucket, string> = {
    error: 'shadow-[inset_2px_0_0_var(--color-error)]',
    warning: 'shadow-[inset_2px_0_0_var(--color-warning)]',
    info: 'shadow-[inset_2px_0_0_var(--ld-accent,var(--color-primary))]',
    debug: 'shadow-[inset_2px_0_0_var(--ld-accent,var(--color-primary))]'
};

const BUCKET_ACTIVE_PILL: Record<LevelBucket, string> = {
    error: 'bg-error/18 text-error',
    warning: 'bg-warning/18 text-warning',
    info: 'bg-info/18 text-info',
    debug: 'bg-base-content/12 text-base-content'
};

const chipClass = (bucket: LevelBucket | null) => [
    'inline-flex shrink-0 items-center justify-center gap-1 h-5 px-1.5 rounded-[3px] text-ld-xs font-medium leading-none whitespace-nowrap tabular-nums cursor-pointer transition-colors',
    levelFilter.value === bucket
        ? bucket === null
            ? 'bg-base-content/14 text-base-content'
            : BUCKET_ACTIVE_PILL[bucket]
        : [
              'hover:bg-base-content/[0.06] hover:text-base-content',
              bucket !== null && bucketCounts.value[bucket] === 0 ? 'text-base-content/35' : 'text-base-content/75'
          ]
];

const bucketLabel = (bucket: LevelBucket) => bucket.charAt(0).toUpperCase() + bucket.slice(1);

const sourceButton = (active: boolean) => [
    'inline-flex items-center justify-center h-full px-2 text-ld-xs font-medium leading-none whitespace-nowrap cursor-pointer not-first:border-l not-first:border-base-content/12 transition-colors',
    active
        ? 'bg-base-content/12 text-base-content'
        : 'text-base-content/60 hover:bg-base-content/[0.06] hover:text-base-content'
];

const toolButton = (active: boolean) => [
    'inline-flex items-center justify-center gap-1.5 h-6 min-w-6 px-1.5 rounded-ld-sm border text-ld-xs cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none',
    active
        ? 'border-warning/35 bg-warning/15 text-warning'
        : 'border-base-content/12 bg-base-content/[0.02] text-base-content/60 hover:bg-base-content/[0.06] hover:text-base-content'
];
</script>

<template>
    <div class="flex flex-col h-full max-h-full min-h-0 min-w-0 overflow-hidden">
        <Teleport
            v-if="levelsInSidebar"
            defer
            to="#ld-buddy-levels"
        >
            <ThemeBuddyGroups
                switches
                :online="levelBuddies.filter((buddy) => buddy.on)"
                :offline="levelBuddies.filter((buddy) => !buddy.on)"
                @toggle="toggleLevelBuddy"
            />
        </Teleport>

        <ViewToolbar
            v-if="!hideHeader"
            :can-clear="totalLogs > 0"
            :on-clear="clear"
            :clear-button="false"
            dense
            class="shrink-0"
        >
            <template #title>
                <div class="flex items-center gap-1.5 shrink-0">
                    <div
                        v-if="!inScreenWindow"
                        role="group"
                        :aria-label="$t('tail_log.source')"
                        class="inline-flex h-6 shrink-0 rounded-ld-sm border border-base-content/12 bg-base-content/[0.02] overflow-hidden"
                        data-ld-action="source"
                    >
                        <button
                            type="button"
                            :aria-pressed="!isTail"
                            :class="sourceButton(!isTail)"
                            @click="isTail = false"
                        >
                            {{ $t('tail_log.from_app') }}
                        </button>
                        <button
                            type="button"
                            :aria-pressed="isTail"
                            :class="sourceButton(isTail)"
                            :title="tailLogStore.filePath || undefined"
                            @click="isTail = true"
                        >
                            Tail File
                        </button>
                    </div>

                    <div
                        v-if="isTail"
                        class="dropdown dropdown-bottom dropdown-start inline-flex items-center shrink-0"
                    >
                        <button
                            tabindex="0"
                            type="button"
                            :aria-label="$t('tail_log.log_files')"
                            :title="tailLogStore.filePath || $t('tail_log.log_files')"
                            class="inline-flex items-center gap-1.5 h-6 max-w-36 px-2 rounded-ld-sm border border-base-content/12 bg-base-content/[0.02] font-mono text-ld-xs font-medium leading-none text-base-content/90 hover:bg-base-content/[0.06] cursor-pointer transition-colors"
                            @click="refreshFiles()"
                        >
                            <span
                                aria-hidden="true"
                                class="size-1.5 rounded-full bg-success shrink-0"
                            ></span>
                            <span class="truncate">{{ fileName || 'laravel.log' }}</span>
                            <ChevronDownIcon class="size-3 text-base-content/45 shrink-0" />
                        </button>
                        <div
                            tabindex="0"
                            role="menu"
                            :aria-label="$t('tail_log.log_files')"
                            class="dropdown-content mt-2 z-[200] w-72 max-h-[60vh] overflow-y-auto p-1.5 rounded-ld-lg border border-base-content/15 bg-base-300 shadow-2xl"
                        >
                            <div class="flex items-center justify-between px-2.5 pt-0.5 pb-1">
                                <span
                                    class="text-ld-2xs font-semibold uppercase tracking-[0.06em] text-base-content/40"
                                    >{{ $t('tail_log.log_files') }}</span
                                >
                                <button
                                    type="button"
                                    class="grid place-items-center size-5 rounded text-base-content/50 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                                    :aria-label="$t('tail_log.rescan')"
                                    @click.stop="refreshFiles()"
                                >
                                    <ArrowPathIcon
                                        class="size-3"
                                        :class="{ 'animate-spin': tailLogStore.loadingFiles }"
                                    />
                                </button>
                            </div>
                            <p
                                v-if="!tailLogStore.loadingFiles && tailLogStore.availableFiles.length === 0"
                                class="px-2.5 py-3 text-center text-xs text-base-content/45"
                            >
                                {{ $t('tail_log.no_log_files_found') }}
                            </p>
                            <button
                                v-for="file in tailLogStore.availableFiles"
                                :key="file.path"
                                type="button"
                                role="menuitemradio"
                                :aria-checked="file.path === tailLogStore.filePath"
                                :title="file.path"
                                class="flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 cursor-pointer transition-colors"
                                @click="selectFile(file.path)"
                            >
                                <span class="flex items-center gap-2 min-w-0">
                                    <CheckIcon
                                        class="size-3.5 text-primary shrink-0"
                                        :class="{ invisible: file.path !== tailLogStore.filePath }"
                                    />
                                    <span class="truncate font-mono text-ld-xs">{{ file.name }}</span>
                                </span>
                                <span class="shrink-0 font-mono text-ld-2xs text-base-content/40">{{
                                    shortDir(file)
                                }}</span>
                            </button>
                            <div class="my-1.5 h-px bg-base-content/10"></div>
                            <button
                                type="button"
                                role="menuitem"
                                class="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/85 hover:bg-base-content/8 hover:text-base-content cursor-pointer transition-colors"
                                @click="pickFile()"
                            >
                                <FolderOpenIcon class="size-3.5 text-base-content/55 shrink-0" />
                                <span>{{ $t('tail_log.choose_another_file') }}</span>
                            </button>
                        </div>
                    </div>
                </div>
            </template>

            <template #chips>
                <div
                    role="group"
                    :aria-label="$t('level')"
                    class="inline-flex items-center h-6 p-0.5 gap-0.5 rounded-ld-sm border border-base-content/12 bg-base-content/[0.02] shrink-0"
                >
                    <button
                        type="button"
                        :aria-pressed="levelFilter === null"
                        :title="`${$t('tail_log.all')} (${totalLogs})`"
                        :class="chipClass(null)"
                        @click="levelFilter = null"
                    >
                        <span>{{ $t('tail_log.all') }}</span>
                        <span class="font-mono text-ld-2xs opacity-75">{{ totalLogs }}</span>
                    </button>
                    <button
                        v-for="bucket in LEVEL_BUCKETS"
                        :key="bucket"
                        type="button"
                        :aria-pressed="levelFilter === bucket"
                        :aria-label="`${bucketLabel(bucket)}: ${bucketCounts[bucket]}`"
                        :title="`${bucketLabel(bucket)} (${bucketCounts[bucket]})`"
                        :class="chipClass(bucket)"
                        @click="levelFilter = levelFilter === bucket ? null : bucket"
                    >
                        <span
                            aria-hidden="true"
                            class="size-2 rounded-full shrink-0 transition-opacity"
                            :class="[
                                BUCKET_DOT[bucket],
                                levelFilter !== bucket && bucketCounts[bucket] === 0 ? 'opacity-45' : ''
                            ]"
                        ></span>
                        <span class="font-mono text-ld-2xs">{{ bucketCounts[bucket] }}</span>
                    </button>
                </div>
            </template>

            <template #right>
                <span
                    v-if="!isTail"
                    class="hidden @3xl:inline shrink-0 font-mono text-ld-xs text-base-content/50 tabular-nums whitespace-nowrap"
                >
                    <strong class="font-semibold text-base-content/85">{{ logs.length }}</strong>
                    {{ logs.length === 1 ? 'entry' : 'entries' }}
                </span>
                <button
                    v-if="!isViewer"
                    type="button"
                    :disabled="isTail"
                    :aria-label="pauseLogsStore.is_paused ? $t('resume') : $t('pause')"
                    :title="pauseLogsStore.is_paused ? $t('resume') : $t('pause')"
                    :class="toolButton(!isTail && pauseLogsStore.is_paused)"
                    data-ld-action="pause"
                    @click="pauseLogsStore.toggle()"
                >
                    <PlayIcon
                        v-if="!isTail && pauseLogsStore.is_paused"
                        class="size-3.5 text-warning"
                    />
                    <IconPause
                        v-else
                        class="size-3.5"
                    />
                </button>

                <div
                    class="dropdown dropdown-bottom dropdown-end inline-flex items-center shrink-0"
                    data-ld-action="options"
                >
                    <button
                        tabindex="0"
                        type="button"
                        aria-label="Log options"
                        title="Log options & observed levels"
                        :class="toolButton(false)"
                        @click.stop
                    >
                        <EllipsisHorizontalIcon class="size-3.5" />
                    </button>

                    <div
                        tabindex="0"
                        role="menu"
                        aria-label="Log options"
                        class="dropdown-content mt-2 z-[200] w-60 max-h-[70vh] overflow-y-auto p-1.5 rounded-ld-lg border border-base-content/15 bg-base-300 shadow-2xl"
                    >
                        <button
                            type="button"
                            role="menuitemcheckbox"
                            :aria-checked="displayLastLog"
                            class="flex items-center justify-between gap-3 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 cursor-pointer transition-colors"
                            @click.stop="displayLastLog = !displayLastLog"
                        >
                            <span>Auto expand newest log</span>
                            <span
                                aria-hidden="true"
                                class="relative inline-flex items-center shrink-0 w-7 h-4 rounded-full transition-colors"
                                :class="displayLastLog ? 'bg-primary' : 'bg-base-content/20'"
                            >
                                <span
                                    class="size-3 rounded-full bg-white shadow-xs transition-transform"
                                    :class="displayLastLog ? 'translate-x-3.5' : 'translate-x-0.5'"
                                ></span>
                            </span>
                        </button>

                        <button
                            v-if="isTail && tailLogStore.filePath"
                            type="button"
                            role="menuitem"
                            class="flex items-center gap-2 w-full px-2.5 py-1.5 mt-0.5 rounded-md text-xs text-error hover:bg-error/12 cursor-pointer transition-colors"
                            @click="clearFile()"
                        >
                            <DocumentMinusIcon class="size-3.5 shrink-0" />
                            <span class="truncate">{{ $t('tail_log.clear_log_file_contents') }}</span>
                        </button>

                        <template v-if="!isTail && !isViewer && !levelsInSidebar && yamlLogLevels.length > 0">
                            <div class="my-1.5 h-px bg-base-content/10"></div>
                            <p
                                class="px-2.5 pt-0.5 pb-1 text-ld-2xs font-semibold uppercase tracking-[0.06em] text-base-content/40"
                            >
                                laradumps.yaml · app.observers.logs
                            </p>
                            <button
                                v-for="control in yamlLogLevels"
                                :key="control.key"
                                type="button"
                                role="menuitemcheckbox"
                                :aria-checked="control.enabled"
                                class="flex items-center justify-between gap-3 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 cursor-pointer transition-colors"
                                @click.stop="
                                    handleConfigChanged('app.observers.logs', { [control.key]: !control.enabled })
                                "
                            >
                                <span class="truncate">{{ control.label }}</span>
                                <span
                                    aria-hidden="true"
                                    class="relative inline-flex items-center shrink-0 w-7 h-4 rounded-full transition-colors"
                                    :class="control.enabled ? 'bg-primary' : 'bg-base-content/20'"
                                >
                                    <span
                                        class="size-3 rounded-full bg-white shadow-xs transition-transform"
                                        :class="control.enabled ? 'translate-x-3.5' : 'translate-x-0.5'"
                                    ></span>
                                </span>
                            </button>
                        </template>
                    </div>
                </div>
            </template>
        </ViewToolbar>

        <PauseBanner
            v-if="!isTail"
            :paused="pauseLogsStore.is_paused"
            class="relative z-20"
        />

        <div
            v-if="isTail && tailLogStore.error"
            class="flex items-center gap-2 text-xs text-warning bg-warning/10 border-b border-warning/20 px-4 py-2"
        >
            <ExclamationTriangleIcon class="w-4 shrink-0" />
            <span class="truncate">{{ tailLogStore.error.message }}</span>
        </div>

        <button
            v-if="!inScreenWindow && store.incomingCount > 0"
            type="button"
            class="w-full shrink-0 text-ld-xs text-primary px-3 py-1.5 border-b border-base-content/[0.08] bg-primary/[0.05] flex items-center justify-center gap-1.5 hover:bg-primary/[0.1] cursor-pointer transition-colors"
            @click="loadNewEntries"
        >
            <ArrowPathIcon class="w-3 h-3" />
            <span>{{ $t('load_new_entries', { count: store.incomingCount }) }}</span>
        </button>

        <div
            ref="listRef"
            class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col"
        >
            <template v-if="logs.length > 0">
                <ol
                    class="list-none m-0 p-0 text-ld-md"
                    data-row-list
                    :aria-label="$t('message')"
                >
                    <li
                        v-for="log in visibleLogs"
                        :key="log.log_id"
                        class="border-b border-base-content/[0.08] transition-colors"
                        :class="[
                            BUCKET_ROW[levelBucket(log.level)],
                            isOpen(log.log_id) ? BUCKET_OPEN_BORDER[levelBucket(log.level)] : ''
                        ]"
                    >
                        <div
                            :id="`ld-anchor-${log.log_id}`"
                            :data-log-id="log.log_id"
                            :data-row-id="log.log_id"
                            tabindex="0"
                            :aria-expanded="isOpen(log.log_id)"
                            class="ld-log-row grid items-center gap-2.5 px-3.5 py-2.5 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                            @click="toggleLogExpand(log.log_id)"
                            @keydown="onRowKeydown($event, log.log_id)"
                        >
                            <span
                                class="inline-flex items-center justify-center w-fit h-5 px-1.5 rounded-ld-sm font-mono text-ld-2xs font-semibold uppercase tracking-[0.04em]"
                                :class="BUCKET_BADGE[levelBucket(log.level)]"
                                :data-log-level="String(log.level || '').toLowerCase()"
                                >{{ log.level }}</span
                            >

                            <div class="min-w-0 flex flex-col gap-0.5">
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <span
                                        class="truncate font-medium"
                                        :class="
                                            levelBucket(log.level) === 'debug'
                                                ? 'text-base-content/60'
                                                : 'text-base-content/95'
                                        "
                                        :title="log.message"
                                        >{{ log.message }}</span
                                    >
                                </div>
                                <div
                                    v-if="log.channel || showOrigin(log)"
                                    class="flex items-center gap-1.5 min-w-0 font-mono text-ld-xs text-base-content/40"
                                >
                                    <span
                                        v-if="log.channel"
                                        class="shrink-0"
                                        >{{ log.channel }}</span
                                    >
                                    <span
                                        v-if="log.channel && showOrigin(log)"
                                        aria-hidden="true"
                                        >·</span
                                    >
                                    <DumpLink
                                        v-if="showOrigin(log)"
                                        :ide-handler="log.ide_handle"
                                        truncate
                                        middle-truncate
                                        :max-length="36"
                                        class="text-info/85 hover:text-info hover:underline"
                                    />
                                </div>
                            </div>

                            <span
                                class="flex items-center gap-2 font-mono text-ld-xs text-base-content/40 tabular-nums whitespace-nowrap"
                                ><RepeatBadge
                                    :repeat="log.repeat"
                                    :tone="BUCKET_BADGE[levelBucket(log.level)]"
                                />{{ dayjs(log.created_at).format('HH:mm:ss') }}</span
                            >
                        </div>

                        <div
                            v-if="isOpen(log.log_id)"
                            class="px-3.5 pt-0.5 pb-3.5 flex flex-col gap-2.5"
                        >
                            <div
                                class="grid gap-2.5"
                                :class="
                                    log.repeat || contextOf(log) || hasRequest(log)
                                        ? 'grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]'
                                        : 'grid-cols-1'
                                "
                            >
                                <div
                                    class="min-w-0 overflow-hidden px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80"
                                >
                                    <div class="flex items-center justify-between gap-2 mb-2">
                                        <span
                                            class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                            >Message &amp; Stack Trace</span
                                        >
                                        <DumpLink
                                            v-if="showOrigin(log)"
                                            :ide-handler="log.ide_handle"
                                            truncate
                                            :max-length="32"
                                            class="font-mono text-ld-xs text-info hover:underline"
                                        />
                                    </div>

                                    <div
                                        class="font-mono text-xs leading-[1.55] font-semibold text-base-content whitespace-pre-wrap break-words"
                                        v-text="log.message"
                                    ></div>

                                    <CodeSnippetPanel
                                        v-if="log.code_snippet?.length"
                                        :key="log.log_id"
                                        class="mt-2.5"
                                        :code-snippet="log.code_snippet"
                                        :ide-handle="log.ide_handle"
                                        :level-bucket="levelBucket(log.level)"
                                        :project-path="currentProjectStore.projectInfo?.path"
                                    />
                                </div>

                                <div
                                    v-if="log.repeat || contextOf(log) || hasRequest(log)"
                                    class="min-w-0 flex flex-col gap-2.5"
                                >
                                    <RepeatOccurrences
                                        v-if="log.repeat"
                                        :repeat="log.repeat"
                                        :last="log.created_at"
                                        :bar="BUCKET_DOT[levelBucket(log.level)]"
                                    />
                                    <div
                                        v-if="contextOf(log) || hasRequest(log)"
                                        class="min-w-0 max-h-80 overflow-auto px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80"
                                    >
                                        <div class="flex items-center justify-between gap-2 mb-2">
                                            <span
                                                class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                                >Details</span
                                            >
                                            <div class="flex items-center gap-1">
                                                <button
                                                    v-if="contextOf(log)"
                                                    type="button"
                                                    class="px-2 py-0.5 rounded-ld-sm border text-ld-xs font-medium cursor-pointer transition-colors"
                                                    :class="
                                                        activeDetailTab(log) === 'context'
                                                            ? 'border-base-content/20 bg-base-content/10 text-base-content'
                                                            : 'border-base-content/10 text-base-content/55 hover:text-base-content'
                                                    "
                                                    @click="setDetailTab(log.log_id, 'context')"
                                                >
                                                    {{ $t('tail_log.context') }}
                                                </button>
                                                <button
                                                    v-if="hasRequest(log)"
                                                    type="button"
                                                    class="px-2 py-0.5 rounded-ld-sm border text-ld-xs font-medium cursor-pointer transition-colors"
                                                    :class="
                                                        activeDetailTab(log) === 'request'
                                                            ? 'border-base-content/20 bg-base-content/10 text-base-content'
                                                            : 'border-base-content/10 text-base-content/55 hover:text-base-content'
                                                    "
                                                    @click="setDetailTab(log.log_id, 'request')"
                                                >
                                                    Request
                                                </button>
                                            </div>
                                        </div>

                                        <div
                                            v-if="contextOf(log) && activeDetailTab(log) === 'context'"
                                            class="text-xs font-mono"
                                            :aria-label="$t('tail_log.context')"
                                        >
                                            <div v-safe-html="contextOf(log)"></div>
                                        </div>

                                        <div
                                            v-else-if="hasRequest(log) && activeDetailTab(log) === 'request'"
                                            class="space-y-3 text-xs"
                                        >
                                            <div
                                                v-if="Object.keys(log.requests?.routeContext || {}).length > 0"
                                                class="space-y-1"
                                            >
                                                <span
                                                    class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                                    >Routing</span
                                                >
                                                <div class="space-y-1 font-mono text-ld-xs">
                                                    <div
                                                        v-if="log.requests.routeContext?.routeName"
                                                        class="flex justify-between gap-2 px-2 py-1 rounded bg-base-content/[0.04]"
                                                    >
                                                        <span class="text-base-content/45">route</span>
                                                        <span class="text-base-content text-right break-all">{{
                                                            log.requests.routeContext.routeName
                                                        }}</span>
                                                    </div>
                                                    <div
                                                        v-if="log.requests.routeContext?.controller"
                                                        class="flex justify-between gap-2 px-2 py-1 rounded bg-base-content/[0.04]"
                                                    >
                                                        <span class="text-base-content/45">controller</span>
                                                        <span class="text-base-content text-right break-all">{{
                                                            log.requests.routeContext.controller
                                                        }}</span>
                                                    </div>
                                                    <div
                                                        v-if="log.requests.routeContext?.middleware"
                                                        class="flex justify-between gap-2 px-2 py-1 rounded bg-base-content/[0.04]"
                                                    >
                                                        <span class="text-base-content/45">middleware</span>
                                                        <span class="text-base-content text-right break-all">{{
                                                            log.requests.routeContext.middleware
                                                        }}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div
                                                v-if="
                                                    log.requests.headers && Object.keys(log.requests.headers).length > 0
                                                "
                                                class="space-y-1"
                                            >
                                                <span
                                                    class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                                    >Headers</span
                                                >
                                                <div class="space-y-1 font-mono text-ld-xs">
                                                    <div
                                                        v-for="(value, key) in log.requests.headers"
                                                        :key="key"
                                                        class="flex justify-between gap-2 px-2 py-1 rounded bg-base-content/[0.04]"
                                                    >
                                                        <span class="text-base-content/45 shrink-0">{{ key }}</span>
                                                        <span class="text-base-content text-right break-all">{{
                                                            value
                                                        }}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div
                                                v-if="log.requests.body"
                                                class="space-y-1"
                                            >
                                                <span
                                                    class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                                    >Body</span
                                                >
                                                <pre
                                                    class="overflow-x-auto rounded bg-base-content/[0.04] px-2.5 py-1.5 font-mono text-ld-xs text-base-content"
                                                ><code>{{ log.requests.body }}</code></pre>
                                            </div>

                                            <div
                                                v-if="log.queries && log.queries.length > 0"
                                                class="space-y-1.5"
                                            >
                                                <span
                                                    class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                                    >Queries</span
                                                >
                                                <div
                                                    v-for="(query, queryIndex) in log.queries"
                                                    :key="queryIndex"
                                                    class="rounded bg-base-content/[0.04] p-2"
                                                >
                                                    <DumpQuery :query="query" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div
                                v-if="canCopy(log)"
                                class="flex items-center justify-end"
                            >
                                <button
                                    type="button"
                                    class="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-ld-sm border border-base-content/15 bg-base-content/[0.04] text-ld-xs font-medium text-base-content/80 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                                    @click="copyToMarkdown(log)"
                                >
                                    <CheckIcon
                                        v-if="copiedLogId === log.log_id"
                                        class="size-3 text-success"
                                    />
                                    <ClipboardDocumentIcon
                                        v-else
                                        class="size-3"
                                    />
                                    <span>{{ copiedLogId === log.log_id ? 'Copied!' : $t('copy_to_markdown') }}</span>
                                </button>
                            </div>
                        </div>
                    </li>
                </ol>

                <div
                    v-if="hasMore"
                    class="py-3 flex justify-center"
                >
                    <button
                        type="button"
                        class="btn btn-ghost btn-xs text-base-content/70"
                        @click="loadMore"
                    >
                        {{ $t('load_more', { count: logs.length - visibleLogs.length }) }}
                    </button>
                </div>
                <ListTail
                    :screen="isTail ? 'tail_logs' : 'logs'"
                    :last-at="logs[0]?.created_at ?? null"
                />
            </template>

            <EmptyHero
                v-else
                class="h-full"
                :screen="isTail ? 'tail_logs' : 'logs'"
            />
        </div>
    </div>
</template>

<style scoped>
.ld-log-row {
    grid-template-columns: 74px minmax(0, 1fr) auto;
}
</style>
