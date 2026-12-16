import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import type { Payload } from '../../ui/types/Payload';
import { compare, keyOf, runOf, type Baseline, type Comparison } from '../compare.ts';
import type { RequestRecord } from '../request-tree';

export function resolveComparison(
    record: RequestRecord | null,
    baseline: Baseline | null,
    loadedIds: Set<string>,
    queries: Payload[]
): Comparison | null {
    if (!record || !baseline || baseline.record_id === record.id || !loadedIds.has(record.id)) return null;
    return compare(baseline, runOf(record, queries));
}

export function useLensBaselines(opts: {
    selectedRecord: ComputedRef<RequestRecord | null>;
    loaded: Ref<Set<string>>;
    queriesForSelected: () => Payload[];
    activeTab: Ref<string>;
    lensJson: (path: string, init?: RequestInit, extraQuery?: string) => Promise<any>;
    copyText?: (text: string) => Promise<void>;
}) {
    const baselines = ref<Baseline[]>([]);

    const setBaselines = (data: { baselines?: Baseline[] } | null) => {
        if (Array.isArray(data?.baselines)) baselines.value = data.baselines;
    };

    const loadBaselines = async () => setBaselines(await opts.lensJson('/baselines'));

    const selectedKey = computed(() => keyOf(opts.selectedRecord.value));

    const selectedBaseline = computed(() => baselines.value.find((b) => b.key === selectedKey.value) ?? null);

    const comparison = computed<Comparison | null>(() =>
        resolveComparison(
            opts.selectedRecord.value,
            selectedBaseline.value,
            opts.loaded.value,
            opts.queriesForSelected()
        )
    );

    const saveBaseline = async (name?: string) => {
        if (!opts.selectedRecord.value) return;
        const trimmed = name?.trim();
        const saved = await opts.lensJson('/baselines', {
            method: 'POST',
            body: JSON.stringify({ record: opts.selectedRecord.value.id, ...(trimmed ? { name: trimmed } : {}) })
        });
        setBaselines(saved);
        if (trimmed && selectedKey.value) {
            const created = Array.isArray(saved?.baselines)
                ? saved.baselines.find((b: Baseline) => b.key === selectedKey.value)
                : null;
            if (created && created.name !== trimmed) {
                setBaselines(
                    await opts.lensJson('/baselines', {
                        method: 'PATCH',
                        body: JSON.stringify({ key: selectedKey.value, name: trimmed })
                    })
                );
            }
        }
    };

    const renameBaseline = async (key: string, name: string) =>
        setBaselines(await opts.lensJson('/baselines', { method: 'PATCH', body: JSON.stringify({ key, name }) }));

    const removeBaseline = async (key: string) =>
        setBaselines(await opts.lensJson('/baselines', { method: 'DELETE' }, `&key=${encodeURIComponent(key)}`));

    const copyComparison = async (cmp: Comparison) => {
        const data = await opts.lensJson(`/compare/${encodeURIComponent(cmp.run.record_id)}`);
        if (typeof data?.markdown !== 'string') return false;
        try {
            if (opts.copyText) await opts.copyText(data.markdown);
            else await navigator.clipboard.writeText(data.markdown);
            return true;
        } catch {
            return false;
        }
    };

    watch(comparison, (cmp) => {
        if (!cmp && opts.activeTab.value === 'compare' && !selectedBaseline.value) opts.activeTab.value = 'home';
    });

    return {
        baselines,
        setBaselines,
        loadBaselines,
        selectedKey,
        selectedBaseline,
        comparison,
        saveBaseline,
        renameBaseline,
        removeBaseline,
        copyComparison
    };
}
