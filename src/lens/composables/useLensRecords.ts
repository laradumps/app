import { computed, getCurrentInstance, onUnmounted, ref, watch, watchEffect, type ComputedRef, type Ref } from 'vue';
import { toInternal } from '../../shared/contract-map.ts';
import type { RequestRecord } from '../request-tree';
import type { LensObserversState, LensPluginState, LensStoreState } from '../settings.ts';
import { noteUnseen } from '../tab-alert.ts';

export type LensConfigDiff = { missing: string[]; removed: string[]; legacy: boolean };

export function computeNeededRecordIds(
    requests: RequestRecord[],
    loaded: Set<string>,
    loading: Map<string, Promise<void>>,
    selected: string | null,
    followLatest: boolean,
    activeTab: string
): string[] {
    const all = !selected || (followLatest && activeTab === 'home');
    return requests
        .filter((r) => !loaded.has(r.id) && !loading.has(r.id) && (all || r.id === selected || r.parent === selected))
        .map((r) => r.id);
}

export function findMissingRecordIds(requests: RequestRecord[], loaded: Set<string>, id: string | null): string[] {
    return id
        ? requests.filter((r) => (r.id === id || r.parent === id) && !loaded.has(r.id)).map((r) => r.id)
        : [];
}

export function useLensRecords(opts: {
    bootRequest: string;
    inTab: boolean;
    tabAlertEnabled: () => boolean;
    requests: Ref<RequestRecord[]>;
    loaded: Ref<Set<string>>;
    selectedRequestId: Ref<string | null>;
    cursor: Ref<string | null>;
    isExpired: Ref<boolean>;
    pageFull: Ref<boolean>;
    pageLimit: Ref<boolean>;
    fetched: Ref<boolean>;
    followLatest: Ref<boolean>;
    activeTab: Ref<string>;
    cleared: Set<string>;
    backendIds: Set<string>;
    plugins: Ref<LensPluginState[]>;
    legacyLivewireOn: Ref<boolean>;
    livewireOn: ComputedRef<boolean>;
    inertiaOn: ComputedRef<boolean>;
    observers: Ref<LensObserversState>;
    store: Ref<LensStoreState | null>;
    configDiff: Ref<LensConfigDiff | null>;
    laravel: Ref<string>;
    setSlowQueryMs: (ms: number) => void;
    keep: (payload: any) => boolean;
    liveApply: (msg: { type: any; content: any }) => void;
    waitingJobRequests: () => string[];
    applyJobUpdates: (updates: any, onNew: (rec: any) => boolean | void) => void;
    newestRequestId: () => string | null;
    canFollow: (newest: string | null) => boolean;
    showRequest: (id: string | null) => void;
    api: {
        page: (params: { since: string | null; jobs: string[]; backend: string | null }) => Promise<Response>;
        records: (ids: string[]) => Promise<RequestRecord[]>;
    };
}) {
    const project = ref<Record<string, unknown>>({});
    const loading = new Map<string, Promise<void>>();
    let defaultPicked = false;
    let followTimer: ReturnType<typeof setTimeout> | null = null;
    let backendCursor: string | null = null;
    let showToken = 0;

    const ingestRecord = (rec: RequestRecord) => {
        if (rec.kind === 'limit') {
            opts.pageLimit.value = true;
            return;
        }
        if (opts.cleared.has(rec.id)) return;
        const existingIndex = opts.requests.value.findIndex((r) => r.id === rec.id);
        if (existingIndex >= 0) {
            opts.requests.value[existingIndex] = rec;
        } else {
            opts.requests.value.push(rec);
            if (opts.inTab && opts.tabAlertEnabled()) noteUnseen(rec);
        }

        if (!Array.isArray(rec.payloads)) return;
        if (opts.loaded.value.has(rec.id)) return;
        opts.loaded.value = new Set(opts.loaded.value).add(rec.id);

        const frame = { project: project.value };
        const at = new Date((Number(rec.started_at) || Date.now() / 1000) * 1000);
        for (const payload of rec.payloads.flatMap((item: any) => toInternal(item, frame))) {
            payload.request_id = rec.id;
            payload.date_time ??= at;
            try {
                if (!opts.keep(payload)) opts.liveApply({ type: payload.type, content: payload });
            } catch (err) {
                console.warn('LaraDumps Lens: skipped a payload', err);
            }
        }
    };

    const loadRecords = async (ids: string[]) => {
        for (let i = 0; i < ids.length; i += 50) {
            const chunk = ids.slice(i, i + 50);
            const batch = opts.api.records(chunk).then(
                (recs) => recs.forEach(ingestRecord),
                () => {}
            );
            chunk.forEach((id) => loading.set(id, batch));
            await batch;
            chunk.forEach((id) => loading.delete(id));
        }
    };

    const showWhenLoaded = (id: string | null, show: () => void) => {
        const token = ++showToken;
        const missing = findMissingRecordIds(opts.requests.value, opts.loaded.value, id);
        if (!missing.length) return show();
        const fresh = missing.filter((m) => !loading.has(m));
        Promise.all([fresh.length && loadRecords(fresh), ...missing.map((m) => loading.get(m))]).then(
            () => token === showToken && show()
        );
    };

    const followNewest = () => {
        if (followTimer) clearTimeout(followTimer);
        followTimer = setTimeout(() => {
            followTimer = null;
            const newest = opts.newestRequestId();
            if (opts.canFollow(newest)) {
                showWhenLoaded(newest, () => opts.canFollow(newest) && opts.showRequest(newest));
            }
        }, 400);
    };

    const ready = ref(false);
    watchEffect(() => {
        if (opts.fetched.value && (!opts.selectedRequestId.value || opts.loaded.value.has(opts.selectedRequestId.value))) {
            ready.value = true;
        }
    });

    const fetchRecords = async (sinceId: string | null = null): Promise<boolean> => {
        if (opts.isExpired.value) return false;

        try {
            const res = await opts.api.page({
                since: sinceId,
                jobs: opts.waitingJobRequests(),
                backend: backendCursor
            });

            if (res.status === 404) {
                opts.isExpired.value = true;
                return false;
            }

            if (!res.ok) {
                return false;
            }

            const data = await res.json();
            if (data && Array.isArray(data.requests)) {
                const newRequests: RequestRecord[] = data.requests;
                if (data.project && typeof data.project === 'object') project.value = data.project;
                if (typeof data.laravel === 'string') opts.laravel.value = data.laravel;
                if (Array.isArray(data.plugins)) {
                    opts.plugins.value = data.plugins as LensPluginState[];
                }
                if (typeof data.livewire === 'boolean') {
                    opts.legacyLivewireOn.value = data.livewire;
                }
                if (!opts.livewireOn.value && opts.activeTab.value === 'livewire') opts.activeTab.value = 'home';
                if (!opts.inertiaOn.value && opts.activeTab.value === 'inertia') opts.activeTab.value = 'home';
                if (data.observers && typeof data.observers === 'object') {
                    opts.observers.value = data.observers as LensObserversState;
                }
                if (data.store && typeof data.store === 'object') opts.store.value = data.store as LensStoreState;
                if (data.slow_query_ms !== undefined) opts.setSlowQueryMs(data.slow_query_ms);
                if (data.config_diff && typeof data.config_diff === 'object') {
                    opts.configDiff.value = data.config_diff as LensConfigDiff;
                }

                for (const rec of newRequests) ingestRecord(rec);
                if (Array.isArray(data.backend) && data.backend.length) {
                    for (const rec of data.backend as RequestRecord[]) {
                        opts.backendIds.add(rec.id);
                        ingestRecord(rec);
                    }
                    backendCursor = data.backend[data.backend.length - 1].id;
                }

                if (data.cursor) {
                    opts.cursor.value = data.cursor;
                }
                opts.pageFull.value = data.truncated === true;

                if (data.job_updates && typeof data.job_updates === 'object') {
                    opts.applyJobUpdates(
                        data.job_updates,
                        (rec: RequestRecord) => !opts.requests.value.some((r) => r.id === rec.id) && ingestRecord(rec)
                    );
                }

                const newest = opts.newestRequestId();
                if (!defaultPicked && opts.requests.value.length > 0) {
                    defaultPicked = true;
                    const page = opts.requests.value.find((r) => r.id === opts.bootRequest);
                    opts.showRequest(
                        opts.followLatest.value && newest
                            ? newest
                            : (page ?? opts.requests.value[opts.requests.value.length - 1]).id
                    );
                } else if (opts.canFollow(newest)) {
                    followNewest();
                }

                return newRequests.length > 0 || (Array.isArray(data.backend) && data.backend.length > 0);
            }
        } catch {}
        return false;
    };

    const neededRecords = computed(() =>
        computeNeededRecordIds(
            opts.requests.value,
            opts.loaded.value,
            loading,
            opts.selectedRequestId.value,
            opts.followLatest.value,
            opts.activeTab.value
        )
    );

    watch(neededRecords, (ids) => ids.length && loadRecords(ids));

    if (getCurrentInstance()) {
        onUnmounted(() => {
            if (followTimer) clearTimeout(followTimer);
        });
    }

    return {
        project,
        ready,
        ingestRecord,
        fetchRecords,
        neededRecords,
        loadRecords,
        showWhenLoaded,
        followNewest
    };
}
