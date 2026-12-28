import { computed } from 'vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useOnboardingStore } from '@/store/onboarding';
import { useProjectShelfStore } from '@/store/project-shelf';

export function useProjectRail() {
    const shelfStore = useProjectShelfStore();
    const onboarding = useOnboardingStore();
    const { isTerminal } = useThemeLayout();

    return { hasRail: computed(() => shelfStore.rail.length > 1 && !onboarding.active && !isTerminal.value) };
}
