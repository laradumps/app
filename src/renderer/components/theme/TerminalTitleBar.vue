<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
    ChevronLeftIcon,
    Cog6ToothIcon,
    TrashIcon
} from '@heroicons/vue/24/outline';
import { closePages, openSettings, pageOpen } from '@/composables/usePages';
import { usePausePayloadStore } from '@/store/pauses';
import { useViewSummary } from '@/composables/useActiveView';
import { useSettingsStore } from '@ui/stores/settings';
import { isViewer } from '../../../shared/platform';

const platform = ref('');
const pauseStore = usePausePayloadStore();
const settingsStore = useSettingsStore();
const { canClear } = useViewSummary();

const titlebarHeight = 40;
const trafficLightPosition = {
    x: 14,
    y: Math.round((titlebarHeight - 12) / 2)
};

const trafficLightSpace = computed(() =>
    platform.value === 'darwin' ? { marginInlineStart: 'var(--ld-traffic-light-space, 4.6rem)' } : undefined
);

const clearShortcut = computed(() => settingsStore.settings.shortcuts?.clear_screen?.originalValue ?? '⌘L');

const clearScreen = () => window.dispatchEvent(new Event('ld-clear-screen'));

const onPlatformReply = (_event: unknown, args: string) => {
    platform.value = args;
};

watch(
    platform,
    (currentPlatform) => {
        if (currentPlatform === 'darwin') {
            window.ipcRenderer?.send('main:set-traffic-lights-position', trafficLightPosition);
        }
    },
    { immediate: true }
);

onMounted(() => {
    window.ipcRenderer?.send('platform');
    window.ipcRenderer?.on('platform.reply', onPlatformReply);
});

onUnmounted(() => {
    window.ipcRenderer?.removeListener('platform.reply', onPlatformReply);
});
</script>

<template>
    <div
        data-ld-part="titlebar"
        data-ld-terminal-bar
        class="ld-titlebar ld-terminal-titlebar relative flex items-center gap-1.5 px-3 shrink-0 z-100 select-none"
        :style="{ height: titlebarHeight + 'px' }"
    >
        <!-- Back + page title when Settings/Cloud overlay is open -->
        <template v-if="pageOpen()">
            <button
                type="button"
                class="grid place-items-center size-7 rounded text-[#9a9a9a] hover:bg-[#222] hover:text-[#e8e8e8] cursor-pointer"
                :style="trafficLightSpace"
                :aria-label="$t('menu.back')"
                :title="$t('menu.back')"
                data-testid="page-back"
                @click="closePages()"
            >
                <ChevronLeftIcon class="size-4" />
            </button>
            <h1 class="absolute left-1/2 -translate-x-1/2 text-xs font-semibold tracking-wide text-[#e2e2e2] pointer-events-none">
                {{ $t('settings.settings') }}
            </h1>
        </template>

        <!-- Terminal screen tabs (teleported from HomeView) -->
        <div
            v-show="!pageOpen()"
            id="ld-terminal-tabs"
            class="flex items-center self-stretch min-w-0 overflow-hidden"
            :style="trafficLightSpace"
        ></div>

        <!-- Views / add screen button (teleported from Screens) -->
        <div
            v-show="!pageOpen()"
            id="terminal-navbar-actions"
            class="flex items-center shrink-0 [-webkit-app-region:no-drag]"
        ></div>

        <!-- Window drag spacer -->
        <div class="flex-1 self-stretch min-w-10 [-webkit-app-region:drag]"></div>

        <!-- Right Warp-style minimal controls -->
        <div
            v-show="!pageOpen()"
            class="flex items-center gap-1 shrink-0"
        >
            <button
                type="button"
                :aria-pressed="pauseStore.is_paused"
                :title="pauseStore.is_paused ? 'Resume capture (pause)' : 'Pause capture (pause)'"
                class="h-7 px-2 rounded text-ld-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                :class="
                    pauseStore.is_paused
                        ? 'bg-[#2a2212] text-[#e5c07b] hover:bg-[#362c17]'
                        : 'text-[#9a9a9a] hover:text-[#e8e8e8] hover:bg-[#202020]'
                "
                @click="pauseStore.toggle()"
            >
                <span
                    class="size-1.5 rounded-full shrink-0"
                    :class="pauseStore.is_paused ? 'bg-[#e5c07b]' : 'bg-[#4ec962]'"
                ></span>
                <span>{{ pauseStore.is_paused ? 'paused' : 'live' }}</span>
            </button>

            <button
                v-if="!isViewer"
                type="button"
                :title="`${$t('clear_screen')} (${clearShortcut})`"
                :aria-label="$t('clear_screen')"
                :disabled="!canClear"
                class="grid place-items-center size-7 rounded text-[#8a8a8a] hover:text-[#e8e8e8] hover:bg-[#202020] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                @click="clearScreen"
            >
                <TrashIcon class="size-3.5" />
            </button>

            <button
                type="button"
                title="Settings (settings)"
                aria-label="Settings"
                class="grid place-items-center size-7 rounded text-[#5c9cf5] bg-[#172434] hover:bg-[#1f3147] transition-colors cursor-pointer"
                @click="openSettings()"
            >
                <Cog6ToothIcon class="size-3.5" />
            </button>
        </div>
    </div>
</template>
