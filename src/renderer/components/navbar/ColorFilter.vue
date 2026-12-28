<script setup lang="ts">
import { computed } from 'vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useColorStore } from '@ui/stores/colors';
import { usePayloadStore } from '@ui/stores/payload';
import { useScreenStore } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { COLOR_DOT, filterableColors } from '@/utils/dumpColors';

const { layout } = useThemeLayout();
const colorStore = useColorStore();
const payloadStore = usePayloadStore();
const screenStore = useScreenStore();
const splitPanesStore = useSplitPanesStore();

const onlyLogs = computed(() => screenStore.screen === 'logs' && !splitPanesStore.splitConfig);
const colors = computed(() =>
    layout.value.sidebar === 'buddies' || onlyLogs.value
        ? []
        : filterableColors(payloadStore.payload, colorStore.colors)
);
const isOn = (color: string) => colorStore.colors.includes(color);
</script>

<template>
    <div
        v-if="colors.length"
        role="group"
        data-ld-part="color-filter"
        :aria-label="$t('color_filter')"
        class="flex shrink-0 items-center [-webkit-app-region:no-drag]"
    >
        <button
            v-for="color in colors"
            :key="color"
            type="button"
            :title="`${$t('color_filter')}: ${$t(`theme_buddies.colors.${color}`)}`"
            :aria-label="$t(`theme_buddies.colors.${color}`)"
            :aria-pressed="isOn(color)"
            class="grid h-7 w-5 cursor-pointer place-items-center rounded-md hover:bg-base-content/8 focus-visible:outline-2 focus-visible:outline-base-content"
            @click="colorStore.add(color)"
        >
            <span
                class="size-2 rounded-full transition-opacity"
                :class="[
                    COLOR_DOT[color],
                    isOn(color)
                        ? 'outline-[1.5px] outline-offset-2 outline-base-content/70'
                        : colorStore.colors.length
                          ? 'opacity-35'
                          : 'opacity-80'
                ]"
            ></span>
        </button>
    </div>
</template>
