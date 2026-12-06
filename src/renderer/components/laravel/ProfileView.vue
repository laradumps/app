<script setup lang="ts">
import { isViewer } from '../../../shared/platform';
import { computed, ref, watch } from 'vue';
import { useProfileStore, type ProfileEntry } from '@/store/profile';
import { useCurrentProject } from '@ui/stores/current-project';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import {
    CheckIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    ClockIcon,
    EllipsisHorizontalIcon,
    FireIcon,
    FunnelIcon,
    MagnifyingGlassIcon,
    PlayIcon,
    Square3Stack3DIcon,
    TrashIcon,
    XMarkIcon
} from '@heroicons/vue/24/outline';
import EmptyState from '@ui/components/EmptyState.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import IconButton from '@ui/components/IconButton.vue';
import PauseBanner from '@/components/common/PauseBanner.vue';
import IconPause from '@/components/Icons/IconPause.vue';
import { usePauseProfileStore } from '@/store/pauses';
import { formatDuration, legendDotColor, parseLabel, typeLabels } from './profile/profileHelpers';
import ProfileTimeline from './profile/ProfileTimeline.vue';
import ProfileHotspots from './profile/ProfileHotspots.vue';
import ProfileFlame from './profile/ProfileFlame.vue';
import ProfileInspector from './profile/ProfileInspector.vue';
import RequestSwitcher from '@/components/common/RequestSwitcher.vue';
import { isOn } from '../../../shared/laradumps-yaml';

const props = defineProps<{
    inScreenWindow?: boolean;
    hideHeader?: boolean;
    yamlConfig?: Record<string, any>;
}>();

const profileStore = useProfileStore();
const pauseProfile = usePauseProfileStore();
const currentProjectStore = useCurrentProject();
const globalSearchStore = useGlobalSearchStore();

const selectedProfile = computed(() => profileStore.selectedProfile);
const profiles = computed(() => profileStore.profileList);
const hasProfile = computed(() => profiles.value.length > 0 && !!selectedProfile.value);

const selectedEntry = ref<ProfileEntry | null>(null);
const flameZoomId = ref<string | null>(null);
const localSearch = ref('');

watch(
    () => profileStore.selectedProfileId,
    () => {
        selectedEntry.value = null;
        flameZoomId.value = null;
    }
);

const effectiveSearch = computed(() => (localSearch.value || globalSearchStore.search || '').trim());

const profileItems = computed(() =>
    profiles.value.map((profile) => {
        const { method, path } = parseLabel(profile.label);
        return {
            id: profile.id,
            method,
            label: path,
            date: profile.date_time,
            count: profile.summary.total_entries,
            duration: profile.total_duration_ms
        };
    })
);

const profilePosition = computed(() => {
    const idx = profileItems.value.findIndex((item) => item.id === profileStore.selectedProfileId);
    return idx === -1 ? null : { i: idx + 1, n: profileItems.value.length };
});

const stepProfile = (delta: number) => {
    if (!profilePosition.value) return;
    const next = profileItems.value[profilePosition.value.i - 1 + delta];
    if (next) selectProfile(next.id);
};

const hiddenTypes = ref<Set<string>>(new Set());
const toggleType = (type: string) => {
    const next = new Set(hiddenTypes.value);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    hiddenTypes.value = next;
};
const resetHiddenTypes = () => {
    hiddenTypes.value = new Set();
};

const viewMode = ref<'hotspots' | 'timeline' | 'flame'>('hotspots');
const showAllEntries = ref(false);
const noiseThresholdMs = ref(1);

const methodCount = computed(
    () => selectedProfile.value?.entries.filter((entry) => entry.type === 'method').length ?? 0
);

const activeFilterCount = computed(() => hiddenTypes.value.size);

const clear = () => {
    if (pauseProfile.is_paused) {
        pauseProfile.toggle();
    }
    selectedEntry.value = null;
    flameZoomId.value = null;
    profileStore.clear();
};

const selectProfile = (id: string | null | undefined) => id && profileStore.selectProfile(id);

const onZoomEntry = (id: string) => {
    viewMode.value = 'flame';
    flameZoomId.value = id;
};

const updateYaml = (section: string, values: Record<string, any>) => {
    if (!props.yamlConfig || !currentProjectStore.projectInfo?.path) return;

    window.ipcRenderer.send('storage.update-section', {
        path: currentProjectStore.projectInfo.path,
        section,
        values
    });
};

const labelFor = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');

const profiler = computed(() => {
    const value = props.yamlConfig?.app?.observers?.profiler;
    return value && typeof value === 'object' ? (value as Record<string, any>) : null;
});
const profilingEnabled = computed(() => isOn(props.yamlConfig?.app?.observers?.profiler));
const toggleProfiling = () => updateYaml('app.observers', { profiler: !profilingEnabled.value });

const yamlProfileOptions = computed(() => {
    if (!profiler.value) return [];
    return Object.entries(profiler.value)
        .filter(([key, value]) => key !== 'enabled' && typeof value === 'boolean')
        .map(([key, value]) => ({ key, label: labelFor(key), enabled: value === true }));
});

const toggleProfileOption = (key: string, current: boolean) => updateYaml('app.observers.profiler', { [key]: !current });

const yamlCaptureOptions = computed(() => {
    const capture = profiler.value?.capture;
    if (!capture || typeof capture !== 'object') return [];
    return Object.entries(capture)
        .filter(([, value]) => typeof value === 'boolean')
        .map(([key, value]) => ({ key, label: labelFor(key), enabled: value === true }));
});

const toggleCapture = (key: string, current: boolean) => {
    const capture = { ...(profiler.value?.capture ?? {}) };
    capture[key] = !current;
    updateYaml('app.observers.profiler', { capture });
};

const hasProfileConfig = computed(
    () =>
        Object.prototype.hasOwnProperty.call(props.yamlConfig?.app?.observers ?? {}, 'profiler') ||
        yamlProfileOptions.value.length > 0 ||
        yamlCaptureOptions.value.length > 0
);

const menuHeading = 'px-2.5 pt-1 pb-1 text-ld-2xs font-semibold uppercase tracking-[0.06em] text-base-content/40';
const menuRow =
    'flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 hover:text-base-content cursor-pointer transition-colors';
</script>

<template>
    <div class="flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
        <!-- Unified 40px Toolbar -->
        <ViewToolbar
            :can-clear="profiles.length > 0"
            :on-clear="hideHeader ? undefined : clear"
            :clear-button="false"
            dense
            v-if="!hideHeader || hasProfile"
            :count="hasProfile ? undefined : profiles.length"
            noun="profile"
            class="shrink-0"
        >
            <template
                v-if="hasProfile && selectedProfile"
                #title
            >
                <!-- Request Switcher + Newer/Older Stepper -->
                <div
                    class="flex items-center min-w-0"
                    :class="{ '[&_button[aria-haspopup=listbox]]:rounded-r-none': profileItems.length > 1 }"
                >
                    <RequestSwitcher
                        variant="pill"
                        :items="profileItems"
                        count-key="profiler.entry_count"
                        :model-value="profileStore.selectedProfileId"
                        @update:model-value="selectProfile"
                    >
                        {{ selectedProfile.summary.total_entries }} spans ·
                        {{ formatDuration(selectedProfile.total_duration_ms) }}
                    </RequestSwitcher>

                    <div
                        v-if="profileItems.length > 1"
                        class="inline-flex h-7 -ml-px rounded-r-md border border-base-content/15 bg-base-content/[0.03] overflow-hidden shrink-0"
                    >
                        <button
                            type="button"
                            class="grid place-items-center w-6 text-base-content/60 hover:bg-base-content/[0.06] hover:text-base-content cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                            :disabled="!profilePosition || profilePosition.i <= 1"
                            title="Newer profile"
                            aria-label="Newer profile"
                            @click="stepProfile(-1)"
                        >
                            <ChevronLeftIcon class="size-3.5" />
                        </button>
                        <button
                            type="button"
                            class="grid place-items-center w-6 border-l border-base-content/12 text-base-content/60 hover:bg-base-content/[0.06] hover:text-base-content cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                            :disabled="!profilePosition || profilePosition.i >= profilePosition.n"
                            title="Older profile"
                            aria-label="Older profile"
                            @click="stepProfile(1)"
                        >
                            <ChevronRightIcon class="size-3.5" />
                        </button>
                    </div>
                </div>

                <!-- Mode Tablist (Hotspots | Timeline | Flame) -->
                <div
                    role="tablist"
                    aria-label="Profiler view mode"
                    class="inline-flex items-center h-7 p-0.5 rounded-md border border-base-content/12 bg-base-content/[0.03] shrink-0"
                >
                    <button
                        type="button"
                        role="tab"
                        :aria-selected="viewMode === 'hotspots'"
                        class="ld-prof-tab inline-flex items-center gap-1.5 h-6 px-2 rounded text-ld-xs font-medium cursor-pointer transition-colors"
                        :class="
                            viewMode === 'hotspots'
                                ? 'bg-base-content/12 text-base-content'
                                : 'text-base-content/55 hover:text-base-content'
                        "
                        @click="viewMode = 'hotspots'"
                    >
                        <FireIcon class="size-3.5" />
                        <span class="hidden @xl:inline">{{ $t('profiler.hotspots') }}</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        :aria-selected="viewMode === 'timeline'"
                        class="ld-prof-tab inline-flex items-center gap-1.5 h-6 px-2 rounded text-ld-xs font-medium cursor-pointer transition-colors"
                        :class="
                            viewMode === 'timeline'
                                ? 'bg-base-content/12 text-base-content'
                                : 'text-base-content/55 hover:text-base-content'
                        "
                        @click="viewMode = 'timeline'"
                    >
                        <ClockIcon class="size-3.5" />
                        <span class="hidden @xl:inline">{{ $t('profiler.timeline') }}</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        :aria-selected="viewMode === 'flame'"
                        class="ld-prof-tab inline-flex items-center gap-1.5 h-6 px-2 rounded text-ld-xs font-medium cursor-pointer transition-colors"
                        :class="
                            viewMode === 'flame'
                                ? 'bg-base-content/12 text-base-content'
                                : 'text-base-content/55 hover:text-base-content'
                        "
                        @click="viewMode = 'flame'"
                    >
                        <Square3Stack3DIcon class="size-3.5" />
                        <span class="hidden @xl:inline">{{ $t('profiler.flame') }}</span>
                    </button>
                </div>

                <!-- Unified Filter Popover (Types + Noise threshold) -->
                <div
                    class="dropdown dropdown-bottom dropdown-start shrink-0"
                    data-ld-action="filter"
                >
                    <button
                        tabindex="0"
                        type="button"
                        aria-label="Filter spans"
                        title="Filter by span type & noise threshold"
                        class="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors"
                        :class="
                            activeFilterCount > 0
                                ? 'border-primary/40 bg-primary/12 text-primary'
                                : 'border-base-content/15 bg-base-content/[0.03] text-base-content/75 hover:bg-base-content/[0.07] hover:text-base-content'
                        "
                    >
                        <FunnelIcon class="size-3.5" />
                        <span class="hidden @2xl:inline">Filter</span>
                        <span
                            v-if="activeFilterCount > 0"
                            class="grid place-items-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-content font-mono text-[0.59375rem] font-bold"
                        >
                            {{ activeFilterCount }}
                        </span>
                    </button>
                    <div
                        tabindex="0"
                        role="menu"
                        aria-label="Filter spans"
                        class="dropdown-content mt-2 z-[200] w-64 max-h-[65vh] overflow-y-auto p-1.5 rounded-ld-lg border border-base-content/15 bg-base-300 shadow-2xl"
                    >
                        <div class="flex items-center justify-between px-2.5 pt-1 pb-1">
                            <span class="text-ld-2xs font-semibold uppercase tracking-[0.06em] text-base-content/40">
                                Span Types
                            </span>
                            <button
                                v-if="hiddenTypes.size > 0"
                                type="button"
                                class="text-ld-2xs text-primary hover:underline cursor-pointer"
                                @click="resetHiddenTypes"
                            >
                                Show all
                            </button>
                        </div>

                        <button
                            v-for="(data, type) in selectedProfile.summary.by_type"
                            :key="type"
                            type="button"
                            role="menuitemcheckbox"
                            :aria-checked="!hiddenTypes.has(type as string)"
                            :class="menuRow"
                            @click="toggleType(type as string)"
                        >
                            <span class="flex items-center gap-2 min-w-0">
                                <span
                                    class="size-2.5 rounded-full shrink-0"
                                    :class="legendDotColor(type as string)"
                                ></span>
                                <span class="truncate">{{ typeLabels[type as string] || type }}</span>
                            </span>
                            <span class="shrink-0 flex items-center gap-2">
                                <span class="font-mono text-ld-2xs text-base-content/45 tabular-nums">
                                    {{ data.count }} · {{ formatDuration(data.total_duration_ms) }}
                                </span>
                                <CheckIcon
                                    class="size-3.5 text-primary"
                                    :class="{ invisible: hiddenTypes.has(type as string) }"
                                />
                            </span>
                        </button>

                        <template v-if="methodCount > 0">
                            <div class="my-1.5 h-px bg-base-content/10"></div>
                            <p :class="menuHeading">Timeline Noise</p>
                            <button
                                type="button"
                                role="menuitemcheckbox"
                                :aria-checked="!showAllEntries"
                                :class="menuRow"
                                @click="showAllEntries = !showAllEntries"
                            >
                                <span>{{ $t('profiler.hide_noise') }}</span>
                                <input
                                    type="checkbox"
                                    class="toggle toggle-primary toggle-xs pointer-events-none"
                                    :checked="!showAllEntries"
                                />
                            </button>
                            <div
                                v-if="!showAllEntries"
                                class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-ld-xs text-base-content/70"
                            >
                                <span>{{ $t('profiler.hide_less_than') }}</span>
                                <div class="inline-flex rounded-md border border-base-content/15 p-0.5 gap-0.5">
                                    <button
                                        v-for="opt in [0.5, 1, 5]"
                                        :key="opt"
                                        type="button"
                                        class="px-1.5 py-0.5 rounded font-mono text-ld-2xs cursor-pointer transition-colors"
                                        :class="
                                            noiseThresholdMs === opt
                                                ? 'bg-primary text-primary-content font-semibold'
                                                : 'text-base-content/60 hover:text-base-content'
                                        "
                                        @click="noiseThresholdMs = opt"
                                    >
                                        {{ opt }}ms
                                    </button>
                                </div>
                            </div>
                        </template>
                    </div>
                </div>

                <!-- Inline Span Search -->
                <div class="relative hidden @lg:flex items-center min-w-32 max-w-52 flex-1">
                    <MagnifyingGlassIcon class="size-3.5 text-base-content/40 absolute left-2.5 pointer-events-none" />
                    <input
                        v-model="localSearch"
                        type="text"
                        placeholder="Filter spans…"
                        aria-label="Filter spans"
                        class="w-full h-7 pl-7 pr-6 rounded-md border border-base-content/15 bg-base-content/[0.03] text-xs text-base-content placeholder:text-base-content/40 focus:outline-none focus:border-primary/50"
                    />
                    <button
                        v-if="localSearch"
                        type="button"
                        aria-label="Clear filter"
                        class="absolute right-1.5 text-base-content/40 hover:text-base-content cursor-pointer"
                        @click="localSearch = ''"
                    >
                        <XMarkIcon class="size-3.5" />
                    </button>
                </div>
            </template>

            <template
                v-if="!hideHeader && !isViewer"
                #pause
            >
                <IconButton
                    :label="pauseProfile.is_paused ? $t('resume') : $t('pause')"
                    variant="base"
                    data-ld-action="pause"
                    @click="pauseProfile.toggle()"
                >
                    <PlayIcon
                        v-if="pauseProfile.is_paused"
                        class="size-4 text-warning"
                    />
                    <IconPause
                        v-else
                        class="size-4"
                    />
                </IconButton>
            </template>

            <template
                v-if="!hideHeader && !isViewer"
                #more
            >
                <div
                    class="dropdown dropdown-bottom dropdown-end"
                    data-ld-action="options"
                >
                    <IconButton
                        tabindex="0"
                        role="button"
                        label="Profiler options"
                        variant="base"
                    >
                        <EllipsisHorizontalIcon class="size-4" />
                    </IconButton>
                    <div
                        tabindex="0"
                        role="menu"
                        :aria-label="$t('settings.settings')"
                        class="dropdown-content mt-2 z-[200] w-60 max-h-[70vh] overflow-y-auto p-1.5 rounded-ld-lg border border-base-content/15 bg-base-300 shadow-2xl"
                    >
                        <template v-if="hasProfileConfig">
                            <p :class="menuHeading">laradumps.yaml · profiler</p>
                            <button
                                type="button"
                                role="menuitemcheckbox"
                                :aria-checked="profilingEnabled"
                                :class="menuRow"
                                @click="toggleProfiling"
                            >
                                <span>{{ $t('profiler.enable_profiling') }}</span>
                                <input
                                    type="checkbox"
                                    class="toggle toggle-primary toggle-xs pointer-events-none"
                                    :checked="profilingEnabled"
                                />
                            </button>

                            <template v-if="yamlProfileOptions.length > 0">
                                <div class="my-1.5 h-px bg-base-content/10"></div>
                                <p :class="menuHeading">{{ $t('profiler.options') }}</p>
                                <button
                                    v-for="control in yamlProfileOptions"
                                    :key="control.key"
                                    type="button"
                                    role="menuitemcheckbox"
                                    :aria-checked="control.enabled"
                                    :class="menuRow"
                                    @click="toggleProfileOption(control.key, control.enabled)"
                                >
                                    <span>{{ control.label }}</span>
                                    <input
                                        type="checkbox"
                                        class="toggle toggle-primary toggle-xs pointer-events-none"
                                        :checked="control.enabled"
                                    />
                                </button>
                            </template>

                            <template v-if="yamlCaptureOptions.length > 0">
                                <div class="my-1.5 h-px bg-base-content/10"></div>
                                <p :class="menuHeading">{{ $t('profiler.capture') }}</p>
                                <button
                                    v-for="control in yamlCaptureOptions"
                                    :key="control.key"
                                    type="button"
                                    role="menuitemcheckbox"
                                    :aria-checked="control.enabled"
                                    :class="menuRow"
                                    @click="toggleCapture(control.key, control.enabled)"
                                >
                                    <span>{{ control.label }}</span>
                                    <input
                                        type="checkbox"
                                        class="toggle toggle-primary toggle-xs pointer-events-none"
                                        :checked="control.enabled"
                                    />
                                </button>
                            </template>
                        </template>

                        <template v-if="profiles.length > 0">
                            <div
                                v-if="hasProfileConfig"
                                class="my-1.5 h-px bg-base-content/10"
                            ></div>
                            <button
                                type="button"
                                role="menuitem"
                                class="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-error hover:bg-error/10 cursor-pointer transition-colors"
                                @click="clear"
                            >
                                <TrashIcon class="size-3.5" />
                                <span>{{ $t('clear_screen') }}</span>
                            </button>
                        </template>
                    </div>
                </div>
            </template>
        </ViewToolbar>

        <!-- Pause Banner -->
        <PauseBanner :paused="pauseProfile.is_paused" />

        <!-- Profile Content + Non-blocking Side Inspector -->
        <div
            v-if="hasProfile && selectedProfile"
            class="flex-1 flex overflow-hidden min-h-0 min-w-0"
        >
            <ProfileTimeline
                v-if="viewMode === 'timeline'"
                :profile="selectedProfile"
                :hidden-types="hiddenTypes"
                :show-all="showAllEntries"
                :threshold="noiseThresholdMs"
                :search-query="effectiveSearch"
                :selected-id="selectedEntry?.id ?? null"
                @select="selectedEntry = $event"
            />
            <ProfileHotspots
                v-else-if="viewMode === 'hotspots'"
                :profile="selectedProfile"
                :hidden-types="hiddenTypes"
                :search-query="effectiveSearch"
                :selected-id="selectedEntry?.id ?? null"
                @select="selectedEntry = $event"
            />
            <ProfileFlame
                v-else
                v-model:zoom-id="flameZoomId"
                :profile="selectedProfile"
                :hidden-types="hiddenTypes"
                :search-query="effectiveSearch"
                :selected-id="selectedEntry?.id ?? null"
                @select="selectedEntry = $event"
            />

            <ProfileInspector
                v-if="selectedEntry"
                :entry="selectedEntry"
                :profile="selectedProfile"
                :can-zoom="true"
                @close="selectedEntry = null"
                @zoom="onZoomEntry"
            />
        </div>

        <!-- Empty state -->
        <div
            v-else
            class="flex-1 flex items-center justify-center p-6"
        >
            <EmptyState screen="profiler" />
        </div>
    </div>
</template>

<style scoped>
.ld-prof-tab {
    position: relative;
}
.ld-prof-tab[aria-selected='true']::after {
    content: '';
    position: absolute;
    inset: auto 5px 1px;
    border-block-end: 2px solid var(--color-primary);
}
</style>
