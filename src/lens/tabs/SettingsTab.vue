<script setup lang="ts">
import { computed } from 'vue';
import {
    HIDEABLE_TAB_LABELS,
    HIDEABLE_TABS,
    LENS_OBSERVERS,
    THEME_MODES,
    type HideableTab,
    type LensObserversState,
    type LensStoreState,
    STORE_LIMITS_MB,
    type LensPluginState,
    type ThemeMode
} from '../settings';

const props = defineProps<{
    settings: LensSettings;
    themeMode: ThemeMode;
    resolvedTheme: 'light' | 'dark';
    pinned: boolean;
    plugins?: LensPluginState[];
    observers?: LensObserversState;
    observerBusy?: string | null;
    observerNotice?: string | null;
    observerError?: string | null;
    store?: LensStoreState | null;
    storeError?: string | null;
}>();
const emit = defineEmits<{
    (e: 'toggle-tab', tab: HideableTab): void;
    (e: 'toggle-observer', observer: string): void;
    (e: 'theme', mode: ThemeMode): void;
    (e: 'pin-tab', tab: string | null): void;
    (e: 'pin'): void;
    (e: 'tab-alert'): void;
    (e: 'tab-icons'): void;
    (e: 'pill-summary'): void;
    (e: 'query-colors'): void;
    (e: 'glass', level: number): void;
    (e: 'store-limit', limitMb: number): void;
}>();

const shownObservers = computed(() =>
    props.plugins?.length
        ? LENS_OBSERVERS.filter((obs) => !props.plugins?.some((p) => p.id === obs.key))
        : LENS_OBSERVERS
);

const THEME_LABELS: Record<ThemeMode, string> = {
    system: 'Auto',
    dark: 'Lens Dark',
    light: 'Lens Light',
    slate: 'Slate Indigo',
    warm: 'Warm Stone',
    sixteen: 'Sixteen 98'
};

const THEME_SWATCHES: Record<ThemeMode, string> = {
    system: 'linear-gradient(135deg, #fafafa 50%, #09090b 50%)',
    dark: 'linear-gradient(135deg, #09090b 65%, #f59e0b 65%)',
    light: 'linear-gradient(135deg, #fafafa 65%, #d97706 65%)',
    slate: 'linear-gradient(135deg, #0f172a 65%, #818cf8 65%)',
    warm: 'linear-gradient(135deg, #f8f7f4 65%, #c2410c 65%)',
    sixteen: 'linear-gradient(135deg, #04001c 65%, #bc3480 65%)'
};

const megabytes = (bytes: number) => (bytes / 1048576).toFixed(1);
const storeLimits = computed(() =>
    props.store && !STORE_LIMITS_MB.includes(props.store.limit_mb)
        ? [...STORE_LIMITS_MB, props.store.limit_mb].sort((a, b) => a - b)
        : STORE_LIMITS_MB
);

const TAB_LABELS: Record<string, string> = { timeline: 'Timeline', ...HIDEABLE_TAB_LABELS };
const PINNABLE_TABS: string[] = ['timeline', ...HIDEABLE_TABS];
</script>

<template>
    <div class="@container h-full overflow-auto p-3 sm:p-4 text-ld-md">
        <div class="grid max-w-6xl items-start gap-5 grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3">
            <div class="space-y-5 min-w-0">
                <section class="min-w-0">
                    <h3 class="text-xs font-medium text-muted mb-2">Appearance</h3>
                    <div
                        class="grid grid-cols-2 sm:grid-cols-3 gap-2"
                        role="radiogroup"
                        aria-label="Theme"
                    >
                        <label
                            v-for="mode in THEME_MODES"
                            :key="mode"
                            class="relative flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors select-none min-w-0"
                            :class="
                                themeMode === mode
                                    ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                                    : 'border-line bg-(--lens-inset) text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong)'
                            "
                        >
                            <input
                                type="radio"
                                name="lens-theme"
                                class="sr-only"
                                :checked="themeMode === mode"
                                @change="emit('theme', mode)"
                            />
                            <span
                                class="size-3.5 rounded-full shrink-0 border border-(--lens-line-strong)"
                                :style="{ background: THEME_SWATCHES[mode] }"
                            ></span>
                            <span class="font-medium text-xs truncate">{{ THEME_LABELS[mode] }}</span>
                        </label>
                    </div>
                    <label class="mt-2 flex items-center gap-3 px-3 py-2.5 rounded-md bg-(--lens-inset)">
                        <span class="min-w-0 flex-1">
                            <span class="block text-xs font-medium text-(--lens-strong)">Glass</span>
                            <span class="block text-ld-xs text-muted mt-0.5">See the page through the panel</span>
                        </span>
                        <input
                            type="range"
                            min="0"
                            max="100"
                            step="5"
                            class="w-28 accent-(--lens-accent) cursor-pointer"
                            aria-label="Glass level"
                            :value="settings.glass"
                            @input="emit('glass', Number(($event.target as HTMLInputElement).value))"
                        />
                        <span class="w-9 text-right font-mono text-xs tabular-nums text-muted">{{
                            settings.glass ? `${settings.glass}%` : 'Off'
                        }}</span>
                    </label>
                </section>

                <section class="min-w-0">
                    <h3 class="text-xs font-medium text-muted mb-2">Panel</h3>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden">
                        <label
                            class="relative flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span class="min-w-0">
                                <span class="block text-xs font-medium text-(--lens-strong)">Dock to bottom</span>
                                <span class="block text-ld-xs text-muted mt-0.5"
                                    >Reserve page space instead of overlapping content</span
                                >
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="pinned"
                                @change="emit('pin')"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="pinned ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                                    :class="pinned ? 'translate-x-4' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>

                        <label
                            class="relative flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span class="min-w-0">
                                <span class="block text-xs font-medium text-(--lens-strong)">Tab title alerts</span>
                                <span class="block text-ld-xs text-muted mt-0.5"
                                    >Highlight browser tab title when new requests arrive</span
                                >
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="settings.tabAlert"
                                @change="emit('tab-alert')"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="settings.tabAlert ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                                    :class="settings.tabAlert ? 'translate-x-4' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>

                        <label
                            class="relative flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span class="min-w-0">
                                <span class="block text-xs font-medium text-(--lens-strong)">Show tab icons</span>
                                <span class="block text-ld-xs text-muted mt-0.5"
                                    >Display icons alongside labels in the top bar</span
                                >
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="settings.tabIcons"
                                @change="emit('tab-icons')"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="settings.tabIcons ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                                    :class="settings.tabIcons ? 'translate-x-4' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>

                        <label
                            class="relative flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span class="min-w-0">
                                <span class="block text-xs font-medium text-(--lens-strong)"
                                    >Show request summary on the button</span
                                >
                                <span class="block text-ld-xs text-muted mt-0.5"
                                    >Query count and issues next to the closed Lens button</span
                                >
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="settings.pillSummary"
                                @change="emit('pill-summary')"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="settings.pillSummary ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                                    :class="settings.pillSummary ? 'translate-x-4' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>

                        <label
                            class="relative flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span class="min-w-0">
                                <span class="block text-xs font-medium text-(--lens-strong)">Query colors</span>
                                <span class="block text-ld-xs text-muted mt-0.5"
                                    >Highlight SQL keywords, strings and numbers</span
                                >
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="settings.queryColors"
                                @change="emit('query-colors')"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="settings.queryColors ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                                    :class="settings.queryColors ? 'translate-x-4' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>

                        <div class="flex items-center justify-between gap-3 px-3 py-2.5">
                            <label
                                for="lens-default-tab"
                                class="min-w-0"
                            >
                                <span class="block text-xs font-medium text-(--lens-strong)">Default tab on load</span>
                                <span class="block text-ld-xs text-muted mt-0.5">Initial tab when reopening Lens</span>
                            </label>
                            <select
                                id="lens-default-tab"
                                class="h-7 px-2 rounded-md border border-(--lens-line-strong) bg-base-100 text-xs text-(--lens-strong) outline-none focus:border-(--lens-accent)"
                                :value="settings.pinnedTab ?? ''"
                                @change="emit('pin-tab', ($event.target as HTMLSelectElement).value || null)"
                            >
                                <option value="">Home</option>
                                <option
                                    v-if="settings.pinnedTab && !PINNABLE_TABS.includes(settings.pinnedTab)"
                                    :value="settings.pinnedTab"
                                >
                                    {{ settings.pinnedTab.replace(/^screen:/, '') }}
                                </option>
                                <option
                                    v-for="tab in PINNABLE_TABS"
                                    :key="tab"
                                    :value="tab"
                                >
                                    {{ TAB_LABELS[tab] }}
                                </option>
                            </select>
                        </div>
                    </div>
                </section>

                <section
                    v-if="store"
                    class="min-w-0"
                >
                    <h3 class="text-xs font-medium text-muted mb-2">Storage</h3>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider)">
                        <div class="flex items-center justify-between gap-3 px-3 py-2.5">
                            <label
                                for="lens-store-limit"
                                class="min-w-0"
                            >
                                <span class="block text-xs font-medium text-(--lens-strong)">Request store</span>
                                <span class="block text-ld-xs text-muted mt-0.5 tabular-nums">
                                    {{ megabytes(store.used_bytes) }} of {{ store.limit_mb }} MB used, oldest pages go
                                    first
                                </span>
                            </label>
                            <select
                                id="lens-store-limit"
                                class="h-7 px-2 rounded-md border border-(--lens-line-strong) bg-base-100 text-xs text-(--lens-strong) outline-none focus:border-(--lens-accent)"
                                :value="store.limit_mb"
                                @change="emit('store-limit', Number(($event.target as HTMLSelectElement).value))"
                            >
                                <option
                                    v-for="limit in storeLimits"
                                    :key="limit"
                                    :value="limit"
                                >
                                    {{ limit }} MB
                                </option>
                            </select>
                        </div>
                        <div class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                            <span class="text-muted">History</span>
                            <span class="text-(--lens-strong) tabular-nums"
                                >{{ megabytes(store.history_bytes) }} MB</span
                            >
                        </div>
                    </div>
                    <p
                        v-if="storeError"
                        class="mt-2 text-ld-xs text-(--lens-error)"
                    >
                        {{ storeError }}
                    </p>
                </section>

                <section class="min-w-0">
                    <h3 class="text-xs font-medium text-muted mb-2">Shortcuts</h3>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider) text-xs">
                        <div class="flex items-center justify-between gap-2 px-3 py-2">
                            <span class="text-muted">Toggle drawer</span>
                            <kbd
                                class="px-1.5 py-0.5 rounded bg-(--lens-raised) border border-line font-mono text-ld-2xs text-(--lens-strong)"
                                >Alt + Shift + L</kbd
                            >
                        </div>
                        <div class="flex items-center justify-between gap-2 px-3 py-2">
                            <span class="text-muted">Filter requests</span>
                            <kbd
                                class="px-1.5 py-0.5 rounded bg-(--lens-raised) border border-line font-mono text-ld-2xs text-(--lens-strong)"
                                >Ctrl/Cmd + K</kbd
                            >
                        </div>
                        <div class="flex items-center justify-between gap-2 px-3 py-2">
                            <span class="text-muted">Close / Minimize</span>
                            <kbd
                                class="px-1.5 py-0.5 rounded bg-(--lens-raised) border border-line font-mono text-ld-2xs text-(--lens-strong)"
                                >Esc</kbd
                            >
                        </div>
                    </div>
                </section>
            </div>

            <div class="space-y-5 min-w-0">
                <section class="min-w-0">
                    <h3 class="text-xs font-medium text-muted mb-2">Visible tabs</h3>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden">
                        <label
                            v-for="tab in HIDEABLE_TABS"
                            :key="tab"
                            class="relative flex items-center justify-between gap-3 px-3 py-2 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                        >
                            <span
                                class="text-xs font-medium truncate"
                                :class="!settings.hiddenTabs.includes(tab) ? 'text-(--lens-strong)' : 'text-muted'"
                                >{{ TAB_LABELS[tab] }}</span
                            >
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="!settings.hiddenTabs.includes(tab)"
                                @change="emit('toggle-tab', tab)"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="
                                    !settings.hiddenTabs.includes(tab)
                                        ? 'bg-(--lens-accent)'
                                        : 'bg-(--lens-line-strong)'
                                "
                            >
                                <span
                                    class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform"
                                    :class="!settings.hiddenTabs.includes(tab) ? 'translate-x-3.5' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>
                    </div>
                    <p class="mt-2 text-xs text-muted">
                        Hidden tabs still record in the background and appear in
                        <strong class="font-medium text-(--lens-strong)">+N hidden</strong> when populated.
                    </p>
                </section>
            </div>

            <section class="min-w-0 @2xl:col-span-2 @5xl:col-span-1 space-y-5">
                <div v-if="plugins?.length">
                    <div class="flex items-baseline justify-between gap-2 mb-2">
                        <h3 class="text-xs font-medium text-muted">Plugins</h3>
                        <code class="text-ld-xs font-mono text-faint">php artisan lens:install</code>
                    </div>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden">
                        <label
                            v-for="plugin in plugins"
                            :key="plugin.id"
                            class="relative flex items-center justify-between gap-3 px-3 py-2 select-none"
                            :class="[
                                plugin.compatible ? 'cursor-pointer hover:bg-(--lens-raised)/50' : 'opacity-65',
                                observerBusy === plugin.id ? 'opacity-60 pointer-events-none' : ''
                            ]"
                        >
                            <span class="min-w-0">
                                <span class="flex items-center gap-1.5">
                                    <span
                                        class="text-xs font-medium leading-tight"
                                        :class="plugin.enabled ? 'text-(--lens-strong)' : 'text-muted'"
                                        >{{ plugin.label }}</span
                                    >
                                    <span
                                        v-if="!plugin.compatible && plugin.notice"
                                        class="rounded px-1 py-0.5 font-mono text-[10px] leading-none bg-(--lens-error-soft) text-(--lens-error)"
                                        >{{ plugin.notice }}</span
                                    >
                                    <span
                                        v-else-if="!plugin.installed"
                                        class="rounded px-1 py-0.5 font-mono text-[10px] leading-none bg-(--lens-raised) text-faint"
                                        >not installed</span
                                    >
                                </span>
                                <span class="block text-ld-xs text-faint mt-0.5 leading-snug">{{
                                    plugin.description
                                }}</span>
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="plugin.enabled"
                                :disabled="!plugin.compatible || observerBusy === plugin.id"
                                @change="emit('toggle-observer', plugin.id)"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="plugin.enabled ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform"
                                    :class="plugin.enabled ? 'translate-x-3.5' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>
                    </div>
                </div>

                <div>
                    <div class="flex items-baseline justify-between gap-2 mb-2">
                        <h3 class="text-xs font-medium text-muted">Observers</h3>
                        <code class="text-ld-xs font-mono text-faint">laradumps.yaml</code>
                    </div>
                    <p
                        v-if="observerError"
                        class="mb-2 px-2.5 py-1.5 rounded-md border border-(--lens-error-ring) bg-(--lens-error-soft) text-xs text-(--lens-error)"
                    >
                        {{ observerError }}
                    </p>
                    <p
                        v-else-if="observerNotice"
                        class="mb-2 px-2.5 py-1.5 rounded-md border border-(--lens-accent-ring) bg-(--lens-accent-soft) text-xs text-(--lens-strong)"
                    >
                        {{ observerNotice }}
                    </p>
                    <div class="rounded-md bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden">
                        <label
                            v-for="obs in shownObservers"
                            :key="obs.key"
                            class="relative flex items-center justify-between gap-3 px-3 py-2 cursor-pointer select-none hover:bg-(--lens-raised)/50"
                            :class="observerBusy === obs.key ? 'opacity-60 pointer-events-none' : ''"
                        >
                            <span class="min-w-0">
                                <span
                                    class="block text-xs font-medium leading-tight"
                                    :class="observers?.[obs.key] ? 'text-(--lens-strong)' : 'text-muted'"
                                    >{{ obs.label }}</span
                                >
                                <span class="block text-ld-xs text-faint mt-0.5 leading-snug">{{
                                    obs.description
                                }}</span>
                            </span>
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="Boolean(observers?.[obs.key])"
                                :disabled="observerBusy === obs.key"
                                @change="emit('toggle-observer', obs.key)"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="observers?.[obs.key] ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform"
                                    :class="observers?.[obs.key] ? 'translate-x-3.5' : 'translate-x-0'"
                                ></span>
                            </span>
                        </label>
                    </div>
                </div>
            </section>
        </div>
    </div>
</template>
