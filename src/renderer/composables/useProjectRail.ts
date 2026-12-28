import { computed, ref } from 'vue';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useOnboardingStore } from '@/store/onboarding';
import { useProjectShelfStore } from '@/store/project-shelf';

const COLLAPSED_KEY = 'laradumps.rail-collapsed';
const collapsed = ref(localStorage.getItem(COLLAPSED_KEY) === '1');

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

    const canCollapse = computed(() => shelfStore.rail.length > 1 && !onboarding.active && !isTerminal.value);
    const hasRail = computed(() => canCollapse.value && !collapsed.value);
    const toggleRail = () => {
        collapsed.value = !collapsed.value;
        localStorage.setItem(COLLAPSED_KEY, collapsed.value ? '1' : '0');
    };

    return { canCollapse, hasRail, toggleRail };
}
