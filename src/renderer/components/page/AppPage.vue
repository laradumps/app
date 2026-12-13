<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { closePages } from '@/composables/usePages';
import { appPlatform } from '../../../shared/platform';

const isWindows = appPlatform === 'win32';

const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || (event.target as HTMLElement | null)?.closest('dialog, input, select, textarea'))
        return;
    closePages();
};
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
    <div class="ld-page absolute inset-0 z-110 flex bg-base-200 text-sm">
        <slot name="nav" />
        <div
            class="min-w-0 flex-1 flex flex-col pr-2.5 pb-2.5 pl-0"
            :class="isWindows ? 'pt-9' : 'pt-2.5'"
        >
            <div
                aria-hidden="true"
                class="h-0 shrink-0 [-webkit-app-region:drag]"
            ></div>
            <div
                class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden rounded-[var(--radius-box,0.75rem)] border border-base-content/8 bg-base-100 px-7 pb-6 shadow-xs"
            >
                <div class="h-5 [-webkit-app-region:drag]"></div>
                <div class="max-w-3xl">
                    <slot />
                </div>
            </div>
        </div>
    </div>
</template>
