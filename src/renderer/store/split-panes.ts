import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

export type SplitDragPreview = {
    screenName: string;
    label: string;
    zone: 'right' | 'bottom' | null;
    x: number;
    y: number;
};

export const useSplitPanesStore = defineStore('split-panes', () => {
    const splitConfig = ref<{
        active: boolean;
        orientation: 'vertical' | 'horizontal';
        screenName: string;
    } | null>(null);

    const sideBySide = computed(
        () => splitConfig.value?.active === true && splitConfig.value.orientation === 'vertical'
    );

    const dragPreview = ref<SplitDragPreview | null>(null);

    const setSplit = (screenName: string, orientation: 'vertical' | 'horizontal') => {
        splitConfig.value = {
            active: true,
            orientation,
            screenName
        };
    };

    const clearSplit = () => {
        splitConfig.value = null;
    };

    return {
        splitConfig,
        sideBySide,
        dragPreview,
        setSplit,
        clearSplit
    };
});
