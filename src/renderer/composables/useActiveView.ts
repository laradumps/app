import { computed, ref } from 'vue';
import { useScreenLists } from '@/composables/useScreenLists';
import { useScreenStore } from '@/store/screen';

export type ActiveView = { owner: symbol; screen: string; count?: number; label: string; canClear: boolean };

export const activeView = ref<ActiveView | null>(null);

export function useViewSummary() {
    const screenStore = useScreenStore();
    const { screenLists } = useScreenLists();
    const active = computed(() => (activeView.value?.screen === screenStore.screen ? activeView.value : null));
    const screenCount = computed(() => active.value?.count ?? screenLists.value[screenStore.screen]?.length ?? 0);
    const countLabel = computed(
        () =>
            active.value?.label ??
            (screenCount.value === 0 ? 'No dumps' : `${screenCount.value} dump${screenCount.value === 1 ? '' : 's'}`)
    );
    const canClear = computed(() => active.value?.canClear ?? false);
    return { screenCount, countLabel, canClear };
}
