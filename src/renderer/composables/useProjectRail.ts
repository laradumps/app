import { computed } from 'vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useOnboardingStore } from '@/store/onboarding';
import { useProjectShelfStore } from '@/store/project-shelf';

const focusFirst = (...selectors: string[]) => {
    const target = selectors.map((selector) => document.querySelector<HTMLElement>(selector)).find(Boolean);
    target?.focus();
    return Boolean(target);
};

export const focusRail = () => focusFirst('[data-project][aria-current]', '[data-project]');

export const focusTabs = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    focusFirst('[role="tab"][data-screen][aria-selected="true"]');
};

export function useProjectRail() {
    const shelfStore = useProjectShelfStore();
    const onboarding = useOnboardingStore();
    const { isTerminal } = useThemeLayout();

    return { hasRail: computed(() => shelfStore.rail.length > 1 && !onboarding.active && !isTerminal.value) };
}
