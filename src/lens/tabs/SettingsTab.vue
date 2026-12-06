<script setup lang="ts">
import {
    HIDEABLE_TAB_LABELS,
    HIDEABLE_TABS,
    LENS_OBSERVERS,
    THEME_MODES,
    type HideableTab,
    type LensObserverKey,
    type LensObserversState,
    type LensSettings,
    type ThemeMode
} from '../settings';

defineProps<{
    settings: LensSettings;
    themeMode: ThemeMode;
    resolvedTheme: 'light' | 'dark';
    pinned: boolean;
    observers?: LensObserversState;
    observerBusy?: string | null;
    observerNotice?: string | null;
    observerError?: string | null;
}>();
const emit = defineEmits<{
    (e: 'toggle-tab', tab: HideableTab): void;
    (e: 'toggle-observer', observer: LensObserverKey): void;
    (e: 'theme', mode: ThemeMode): void;
    (e: 'brightness', value: number): void;
    (e: 'warmth', value: number): void;
    (e: 'pin'): void;
    (e: 'tab-alert'): void;
    (e: 'tab-icons'): void;
}>();

const THEME_LABELS: Record<ThemeMode, string> = {
    system: 'System',
    light: 'Light',
    dark: 'Dark',
    terminal: 'Terminal'
};

const THEME_SWATCHES: Record<ThemeMode, string> = {
    system: 'linear-gradient(135deg, #f3f5f8 50%, #262a33 50%)',
    light: '#f3f5f8',
    dark: '#262a33',
    terminal: 'linear-gradient(135deg, #0c0c0c 60%, #4ec962 60%)'
};

const TAB_LABELS = HIDEABLE_TAB_LABELS;
</script>

<template>
    <div class="@container h-full overflow-auto p-4 text-ld-md">
        <div class="grid max-w-6xl items-start gap-6 grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3">
        <div class="space-y-5 min-w-0">
        <section class="min-w-0">
            <h3 class="text-ld-xs font-medium uppercase tracking-wider text-muted mb-2">Appearance</h3>
            <div class="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2" role="radiogroup" aria-label="Theme">
                <label
                    v-for="mode in THEME_MODES"
                    :key="mode"
                    class="relative flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors select-none min-w-0"
                    :class="
                        themeMode === mode
                            ? 'border-(--lens-accent) bg-(--lens-selected) text-(--lens-strong)'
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
                        class="size-3 rounded-full shrink-0 border border-(--lens-line-strong)"
                        :style="{ background: THEME_SWATCHES[mode] }"
                    ></span>
                    <span class="font-medium text-xs whitespace-nowrap">{{ THEME_LABELS[mode] }}</span>
                </label>
            </div>
            <p class="mt-2 text-xs text-muted">
                System follows the OS light or dark mode. Terminal switches Lens to a monochrome CLI look.
            </p>
            <div
                v-if="resolvedTheme === 'dark'"
                class="mt-3 p-2.5 rounded-lg border border-line bg-(--lens-inset) space-y-1.5"
            >
                <div class="flex items-center justify-between text-xs">
                    <label for="lens-dark-brightness" class="font-medium text-(--lens-strong)">Brightness</label>
                    <div class="flex items-center gap-2">
                        <span class="font-mono tabular-nums text-muted">{{ settings.darkBrightness }}%</span>
                        <button
                            v-if="settings.darkBrightness !== 100"
                            type="button"
                            class="text-ld-xs text-(--lens-link) hover:underline cursor-pointer"
                            @click="emit('brightness', 100)"
                        >
                            Reset
                        </button>
                    </div>
                </div>
                <div class="flex items-center gap-2.5">
                    <span class="text-ld-xs text-muted">Darker</span>
                    <input
                        id="lens-dark-brightness"
                        type="range"
                        min="60"
                        max="130"
                        step="5"
                        class="flex-1 h-1.5 accent-(--lens-accent) cursor-pointer"
                        :value="settings.darkBrightness"
                        @input="emit('brightness', Number(($event.target as HTMLInputElement).value))"
                    />
                    <span class="text-ld-xs text-muted">Brighter</span>
                </div>
            </div>
            <div
                v-else
                class="mt-3 p-2.5 rounded-lg border border-line bg-(--lens-inset) space-y-1.5"
            >
                <div class="flex items-center justify-between text-xs">
                    <label for="lens-light-warmth" class="font-medium text-(--lens-strong)">Reading warmth</label>
                    <div class="flex items-center gap-2">
                        <span class="font-mono tabular-nums text-muted">{{ settings.lightWarmth }}%</span>
                        <button
                            v-if="settings.lightWarmth !== 0"
                            type="button"
                            class="text-ld-xs text-(--lens-link) hover:underline cursor-pointer"
                            @click="emit('warmth', 0)"
                        >
                            Reset
                        </button>
                    </div>
                </div>
                <div class="flex items-center gap-2.5">
                    <span class="text-ld-xs text-muted">Crisp</span>
                    <input
                        id="lens-light-warmth"
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        class="flex-1 h-1.5 accent-(--lens-accent) cursor-pointer"
                        :value="settings.lightWarmth"
                        @input="emit('warmth', Number(($event.target as HTMLInputElement).value))"
                    />
                    <span class="text-ld-xs text-muted">Warm</span>
                </div>
            </div>
        </section>

        <section class="min-w-0">
            <h3 class="text-ld-xs font-medium uppercase tracking-wider text-muted mb-2">Shortcuts</h3>
            <ul class="space-y-1.5 text-xs text-muted">
                <li><kbd class="font-mono text-(--lens-strong)">Alt/Option + Shift + L</kbd> opens or closes Lens.</li>
                <li><kbd class="font-mono text-(--lens-strong)">Ctrl/Cmd + K</kbd> filters the requests, from inside the drawer.</li>
                <li><kbd class="font-mono text-(--lens-strong)">Esc</kbd> closes the drawer.</li>
            </ul>
        </section>
        </div>

        <div class="space-y-5 min-w-0">
        <section class="min-w-0">
            <h3 class="text-ld-xs font-medium uppercase tracking-wider text-muted mb-2">Panel</h3>
            <label
                class="relative flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors select-none min-w-0"
                :class="
                    pinned
                        ? 'border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong)'
                        : 'border-line bg-transparent text-base-content hover:border-(--lens-line-strong)'
                "
            >
                <input
                    type="checkbox"
                    class="sr-only"
                    :checked="pinned"
                    @change="emit('pin')"
                />
                <span
                    aria-hidden="true"
                    class="mt-0.5 grid place-items-center size-4 rounded border shrink-0 transition-colors"
                    :class="
                        pinned
                            ? 'bg-(--lens-accent) border-(--lens-accent) text-(--lens-warn-content)'
                            : 'border-(--lens-line-strong) bg-base-100'
                    "
                >
                    <svg v-if="pinned" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="2 6.5 4.7 9 10 3" />
                    </svg>
                </span>
                <span class="min-w-0">
                    <span class="block font-medium">Dock to the bottom</span>
                    <span class="block text-xs text-muted mt-0.5"
                        >Pushes the page up instead of covering it and folds down to a bar. Off: the panel floats over the
                        page.</span
                    >
                </span>
            </label>
            <label
                class="relative mt-2 flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors select-none"
                :class="
                    settings.tabAlert
                        ? 'border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong)'
                        : 'border-line bg-transparent text-base-content hover:border-(--lens-line-strong)'
                "
            >
                <input
                    type="checkbox"
                    class="sr-only"
                    :checked="settings.tabAlert"
                    @change="emit('tab-alert')"
                />
                <span
                    aria-hidden="true"
                    class="mt-0.5 grid place-items-center size-4 rounded border shrink-0 transition-colors"
                    :class="
                        settings.tabAlert
                            ? 'bg-(--lens-accent) border-(--lens-accent) text-(--lens-warn-content)'
                            : 'border-(--lens-line-strong) bg-base-100'
                    "
                >
                    <svg v-if="settings.tabAlert" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="2 6.5 4.7 9 10 3" />
                    </svg>
                </span>
                <span class="min-w-0">
                    <span class="block font-medium">Flag new requests in the tab title</span>
                    <span class="block text-xs text-muted mt-0.5"
                        >When Lens is open in its own tab and you are on the page, the tab title and icon blink what arrived.</span
                    >
                </span>
            </label>
            <label
                class="relative mt-2 flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors select-none"
                :class="
                    settings.tabIcons
                        ? 'border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong)'
                        : 'border-line bg-transparent text-base-content hover:border-(--lens-line-strong)'
                "
            >
                <input
                    type="checkbox"
                    class="sr-only"
                    :checked="settings.tabIcons"
                    @change="emit('tab-icons')"
                />
                <span
                    aria-hidden="true"
                    class="mt-0.5 grid place-items-center size-4 rounded border shrink-0 transition-colors"
                    :class="
                        settings.tabIcons
                            ? 'bg-(--lens-accent) border-(--lens-accent) text-(--lens-warn-content)'
                            : 'border-(--lens-line-strong) bg-base-100'
                    "
                >
                    <svg v-if="settings.tabIcons" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="2 6.5 4.7 9 10 3" />
                    </svg>
                </span>
                <span class="min-w-0">
                    <span class="block font-medium">Show icons on tabs</span>
                    <span class="block text-xs text-muted mt-0.5"
                        >Display a small icon next to each tab name in the top bar.</span
                    >
                </span>
            </label>
        </section>

        <section class="min-w-0">
            <h3 class="text-ld-xs font-medium uppercase tracking-wider text-muted mb-2">Visible tabs</h3>
            <ul class="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
                <li
                    v-for="tab in HIDEABLE_TABS"
                    :key="tab"
                    class="min-w-0"
                >
                    <label
                        class="relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors select-none min-w-0"
                        :class="
                            !settings.hiddenTabs.includes(tab)
                                ? 'border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong)'
                                : 'border-line bg-transparent text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong)'
                        "
                    >
                        <input
                            type="checkbox"
                            class="sr-only"
                            :checked="!settings.hiddenTabs.includes(tab)"
                            @change="emit('toggle-tab', tab)"
                        />
                        <span
                            aria-hidden="true"
                            class="grid place-items-center size-4 rounded border shrink-0 transition-colors"
                            :class="
                                !settings.hiddenTabs.includes(tab)
                                    ? 'bg-(--lens-accent) border-(--lens-accent) text-(--lens-warn-content)'
                                    : 'border-(--lens-line-strong) bg-base-100'
                            "
                        >
                            <svg v-if="!settings.hiddenTabs.includes(tab)" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <polyline points="2 6.5 4.7 9 10 3" />
                            </svg>
                        </span>
                        <span class="font-medium text-xs truncate">{{ TAB_LABELS[tab] }}</span>
                    </label>
                </li>
            </ul>
            <p class="mt-2 text-xs text-muted">
                A hidden tab leaves the tab bar and the Home cards; requests still record it. When a request has data for a hidden tab, a <strong class="font-medium text-(--lens-strong)">+N hidden</strong> chip appears at the end of the bar.
            </p>
        </section>
        </div>

        <section class="min-w-0">
            <h3 class="text-ld-xs font-medium uppercase tracking-wider text-muted mb-2">Observers (laradumps.yaml)</h3>
            <p class="text-xs text-muted mb-2">
                Saved directly to <code class="font-mono text-(--lens-strong)">laradumps.yaml</code>. Disabled observers stop recording; changes apply on the next request.
            </p>
            <p v-if="observerError" class="mb-2 px-2.5 py-1.5 rounded-md border border-error/40 bg-error/10 text-xs text-error">
                {{ observerError }}
            </p>
            <p v-else-if="observerNotice" class="mb-2 px-2.5 py-1.5 rounded-md border border-(--lens-accent)/40 bg-(--lens-selected) text-xs text-(--lens-strong)">
                {{ observerNotice }}
            </p>
            <ul class="grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-2">
                <li
                    v-for="obs in LENS_OBSERVERS"
                    :key="obs.key"
                    class="min-w-0"
                >
                    <label
                        class="relative flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors select-none min-w-0"
                        :class="[
                            observers?.[obs.key]
                                ? 'border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong)'
                                : 'border-line bg-transparent text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong)',
                            observerBusy === obs.key ? 'opacity-60 pointer-events-none' : ''
                        ]"
                    >
                        <input
                            type="checkbox"
                            class="sr-only"
                            :checked="Boolean(observers?.[obs.key])"
                            :disabled="observerBusy === obs.key"
                            @change="emit('toggle-observer', obs.key)"
                        />
                        <span
                            aria-hidden="true"
                            class="mt-0.5 grid place-items-center size-4 rounded border shrink-0 transition-colors"
                            :class="
                                observers?.[obs.key]
                                    ? 'bg-(--lens-accent) border-(--lens-accent) text-(--lens-warn-content)'
                                    : 'border-(--lens-line-strong) bg-base-100'
                            "
                        >
                            <svg v-if="observers?.[obs.key]" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <polyline points="2 6.5 4.7 9 10 3" />
                            </svg>
                        </span>
                        <span class="min-w-0">
                            <span class="block font-medium text-xs leading-tight">{{ obs.label }}</span>
                            <span class="block text-[11px] text-muted mt-0.5 leading-snug">{{ obs.description }}</span>
                        </span>
                    </label>
                </li>
            </ul>
        </section>
        </div>
    </div>
</template>
