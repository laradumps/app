<script setup lang="ts">
import { computed } from 'vue';
import { useSplitPanesStore } from '@/store/split-panes';

const splitPanesStore = useSplitPanesStore();
const preview = computed(() => splitPanesStore.dragPreview);
</script>

<template>
    <div
        v-if="preview"
        class="pointer-events-none absolute inset-0 z-9998 overflow-hidden"
    >
        <div
            v-if="preview.zone"
            class="absolute inset-2 flex gap-2"
            :class="preview.zone === 'bottom' ? 'flex-col' : 'flex-row'"
        >
            <div class="flex-1 rounded-lg border border-base-content/10 bg-transparent" />
            <div
                class="flex flex-1 items-center justify-center rounded-lg border-2 border-primary/50 bg-primary/10 backdrop-blur-[2px] transition-all duration-150"
            >
                <span class="rounded-md bg-base-200/90 px-3 py-1.5 text-xs font-medium text-base-content shadow-sm">
                    {{ preview.zone === 'right' ? 'Drop to split right' : 'Drop to split bottom' }}
                </span>
            </div>
        </div>

        <Teleport to="body">
            <div
                class="pointer-events-none fixed z-99999 -translate-x-1/2 -translate-y-1/2 rounded-md border border-primary/40 bg-base-200/95 px-2.5 py-1 text-xs font-medium text-base-content shadow-lg"
                :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
            >
                {{ preview.label }}
            </div>
        </Teleport>
    </div>
</template>
