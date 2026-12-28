import { computed, ref, watch, type ComputedRef } from 'vue';
import type { RequestRecord } from '../../lens/request-tree';

type Grouped = { requests: RequestRecord[]; byRequest: Map<string, unknown> };

const picks = new Map<string, { id: string; seen: ReadonlySet<string> }>();

export function useRequestSelection(grouped: ComputedRef<Grouped>, scope: () => string) {
    const latestId = computed(() => grouped.value.requests.at(-1)?.id ?? null);
    const selectedId = ref<string | null>(null);
    const following = ref(true);
    const seen = ref<ReadonlySet<string>>(new Set());

    const markSeen = () => {
        seen.value = new Set(grouped.value.requests.map((r) => r.id));
        if (following.value || !selectedId.value) picks.delete(scope());
        else picks.set(scope(), { id: selectedId.value, seen: seen.value });
    };

    watch(
        [latestId, () => grouped.value.byRequest],
        ([latest, byRequest]) => {
            if (!following.value && selectedId.value && byRequest.has(selectedId.value)) return;
            const kept = picks.get(scope());
            const found = kept && byRequest.has(kept.id) ? kept : null;
            selectedId.value = found?.id ?? latest;
            seen.value = found?.seen ?? new Set();
            following.value = !found;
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
