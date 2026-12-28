<script setup lang="ts">
import { computed } from 'vue';
import { useSplitPanesStore } from '@/store/split-panes';

const props = defineProps<{ size: number }>();

const splitPanesStore = useSplitPanesStore();
const preview = computed(() => splitPanesStore.dragPreview);

const pane = computed(() => {
    const zone = preview.value?.zone;
    const main = zone && document.querySelector('[data-ld-part="window"] main')?.getBoundingClientRect();
    if (!main) return null;

    const { left, right, bottom } = main;
    if (zone === 'bottom') {
        const top = main.top + (main.height * props.size) / 100;
        return { left, top, width: main.width, height: bottom - top, title: 32 };
    }
    const tabRow = document.getElementById('ld-mac-navigation')?.getBoundingClientRect();
    const top = tabRow?.height ? tabRow.top : main.top;
    const start = left + (main.width * props.size) / 100;
    return { left: start, top, width: right - start, height: bottom - top, title: tabRow?.height || 32 };
});
</script>

<template>
    <Teleport
        v-if="preview"
        to="[data-ld-part='window']"
    >
        <div
            v-if="pane"
            data-ld-part="split-preview"
            class="pointer-events-none fixed z-9998 flex flex-col bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-base-100))]"
            :class="preview.zone === 'right' ? 'border-l border-primary/50' : 'border-t border-primary/50'"
            :style="{
                left: `${pane.left}px`,
                top: `${pane.top}px`,
                width: `${pane.width}px`,
                height: `${pane.height}px`
            }"
        >
            <div
                class="flex shrink-0 items-center border-b border-base-content/10 pl-3 text-ld-xs font-medium text-base-content/75"
                :style="{ height: `${pane.title}px` }"
            >
                {{ preview.label }}
            </div>
            <div class="flex flex-1 items-center justify-center text-ld-sm text-base-content/70">
                {{ preview.zone === 'right' ? 'Drop to split right' : 'Drop to split bottom' }}
            </div>
        </div>

        <div
            class="pointer-events-none fixed z-99999 -translate-x-1/2 -translate-y-1/2 rounded-md border border-primary/40 bg-base-200/95 px-2.5 py-1 text-xs font-medium text-base-content shadow-lg"
            :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
        >
            {{ preview.label }}
        </div>
    </Teleport>
</template>
