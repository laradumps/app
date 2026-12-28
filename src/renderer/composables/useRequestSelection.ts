import { computed, ref, watch, type ComputedRef } from 'vue';
import type { RequestRecord } from '../../lens/request-tree';

type Grouped = { requests: RequestRecord[]; byRequest: Map<string, unknown> };

export function useRequestSelection(grouped: ComputedRef<Grouped>) {
    const latestId = computed(() => grouped.value.requests.at(-1)?.id ?? null);
    const selectedId = ref<string | null>(null);
    const following = ref(true);
    const seen = ref<ReadonlySet<string>>(new Set());

    const markSeen = () => {
        seen.value = new Set(grouped.value.requests.map((r) => r.id));
    };

    watch(
        [latestId, () => grouped.value.byRequest],
        ([latest, byRequest]) => {
            if (following.value || !selectedId.value || !byRequest.has(selectedId.value)) {
                selectedId.value = latest;
                following.value = true;
            }
        },
        { immediate: true }
    );

    const select = (id: string | null) => {
        selectedId.value = id;
        following.value = id === latestId.value;
        markSeen();
    };
    const selectLatest = () => select(latestId.value);

    const newCount = computed(() =>
        following.value ? 0 : grouped.value.requests.filter((r) => !seen.value.has(r.id)).length
    );

    return { selectedId, newCount, select, selectLatest, markSeen };
}
