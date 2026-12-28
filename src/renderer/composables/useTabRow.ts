import { computed } from 'vue';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';

export function useTabRow() {
    const nativeSkin = useNativeSkin();
    const { isTerminal } = useThemeLayout();

    return computed(() => nativeSkin.value && !isTerminal.value);
}
