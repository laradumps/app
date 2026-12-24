import { computed, ref } from 'vue';
import type { createLensApi } from '../lens-api';
import {
    observerSavedNotice,
    type LensObserverKey,
    type LensObserversState,
    type LensPluginState,
    type LensStoreState
} from '../settings';
import type { LensConfigDiff } from './useLensRecords';

export function useLensConfig(api: Pick<ReturnType<typeof createLensApi>, 'json' | 'url'>) {
    const plugins = ref<LensPluginState[]>([]);
    const legacyLivewireOn = ref(false);
    const livewireOn = computed(() => {
        const plugin = plugins.value.find((entry) => entry.id === 'livewire');
        return plugin ? plugin.active : legacyLivewireOn.value;
    });
    const inertiaOn = computed(() => plugins.value.some((entry) => entry.id === 'inertia' && entry.active));
    const configDiff = ref<LensConfigDiff | null>(null);
    const configFixing = ref(false);
    const configFixed = ref(false);
    const configDiffCount = computed(() =>
        configDiff.value
            ? configDiff.value.missing.length + configDiff.value.removed.length + (configDiff.value.legacy ? 1 : 0)
            : 0
    );
    const configDiffTitle = computed(() => {
        if (!configDiff.value) return '';
        const parts: string[] = [];
        if (configDiff.value.missing.length) parts.push(`Add: ${configDiff.value.missing.join(', ')}`);
        if (configDiff.value.removed.length) parts.push(`Prune: ${configDiff.value.removed.join(', ')}`);
        if (configDiff.value.legacy) parts.push('Migrate v1 → v2');
        return parts.join(' · ');
    });
    const syncConfig = async () => {
        if (configFixing.value) return;
        configFixing.value = true;
        try {
            const res = await api.json('/sync-config', { method: 'POST' });
            if (res?.ok) {
                configDiff.value = res.config_diff ?? { missing: [], removed: [], legacy: false };
                configFixed.value = true;
                setTimeout(() => (configFixed.value = false), 2500);
            }
        } finally {
            configFixing.value = false;
        }
    };
    const observers = ref<LensObserversState>({});
    const observerBusy = ref<string | null>(null);
    const observerNotice = ref<string | null>(null);
    const observerError = ref<string | null>(null);
    const store = ref<LensStoreState | null>(null);
    const storeError = ref<string | null>(null);
    const post = async (path: string, body: unknown) => {
        const response = await fetch(api.url(path), {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            cache: 'no-store',
            body: JSON.stringify(body)
        });
        return { ok: response.ok, status: response.status, res: await response.json().catch(() => null) };
    };
    const setStoreLimit = async (limitMb: number) => {
        storeError.value = null;
        try {
            const { ok, status, res } = await post('/store', { limit_mb: limitMb });
            if (ok && res?.store) store.value = res.store as LensStoreState;
            else storeError.value = res?.error ?? `Could not update laradumps.yaml (HTTP ${status}).`;
        } catch {
            storeError.value = 'Could not update laradumps.yaml.';
        }
    };
    const toggleYamlObserver = async (key: string) => {
        if (observerBusy.value) return;
        observerBusy.value = key;
        observerNotice.value = null;
        observerError.value = null;
        const plugin = plugins.value.find((entry) => entry.id === key);
        const current = plugin ? plugin.enabled : Boolean(observers.value[key as LensObserverKey]);
        const nextEnabled = !current;
        try {
            const { ok, status, res } = await post('/observers', { observer: key, enabled: nextEnabled });
            if (ok && res?.ok && res.observers && typeof res.observers === 'object') {
                observers.value = res.observers as LensObserversState;
                if (Array.isArray(res.plugins)) plugins.value = res.plugins as LensPluginState[];
                if (typeof res.livewire === 'boolean') legacyLivewireOn.value = res.livewire;
                observerNotice.value = observerSavedNotice(key, nextEnabled, plugins.value);
            } else {
                observerError.value =
                    res?.error ??
                    (status === 404
                        ? 'This project needs the updated laradumps PHP package (POST /observers returned 404).'
                        : `Could not update laradumps.yaml (HTTP ${status}).`);
            }
        } catch {
            observerError.value = 'Could not update laradumps.yaml.';
        } finally {
            observerBusy.value = null;
        }
    };

    return {
        plugins,
        legacyLivewireOn,
        livewireOn,
        inertiaOn,
        configDiff,
        configFixing,
        configFixed,
        configDiffCount,
        configDiffTitle,
        syncConfig,
        observers,
        observerBusy,
        observerNotice,
        observerError,
        store,
        storeError,
        setStoreLimit,
        toggleYamlObserver
    };
}
