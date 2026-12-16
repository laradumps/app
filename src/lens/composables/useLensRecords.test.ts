import assert from 'node:assert/strict';
import test from 'node:test';
import { computed, ref } from 'vue';
import type { RequestRecord } from '../request-tree';
import { computeNeededRecordIds, findMissingRecordIds, useLensRecords } from './useLensRecords.ts';

function makeRecord(overrides: Partial<RequestRecord> = {}): RequestRecord {
    return {
        id: 'req-1',
        kind: 'page',
        method: 'GET',
        path: '/orders',
        status: 200,
        duration_ms: 12,
        started_at: 1000,
        ...overrides
    };
}

test('computeNeededRecordIds and findMissingRecordIds filter loaded, loading, and selected/child records', () => {
    const requests = [
        makeRecord({ id: 'r1' }),
        makeRecord({ id: 'r2' }),
        makeRecord({ id: 'r2-job', kind: 'job', parent: 'r2' }),
        makeRecord({ id: 'r3' })
    ];
    const loaded = new Set(['r1']);
    const loading = new Map<string, Promise<void>>([['r3', Promise.resolve()]]);

    assert.deepEqual(computeNeededRecordIds(requests, loaded, loading, 'r2', false, 'queries'), ['r2', 'r2-job']);
    assert.deepEqual(computeNeededRecordIds(requests, loaded, loading, 'r2', true, 'home'), ['r2', 'r2-job']);
    assert.deepEqual(findMissingRecordIds(requests, loaded, 'r2'), ['r2', 'r2-job']);
    assert.deepEqual(findMissingRecordIds(requests, loaded, null), []);
});

test('useLensRecords handles limit/cleared records, dedup updates, 404 expiry, and initial selection', async () => {
    const requests = ref<RequestRecord[]>([]);
    const loaded = ref(new Set<string>());
    const selectedRequestId = ref<string | null>(null);
    const cursor = ref<string | null>(null);
    const isExpired = ref(false);
    const pageFull = ref(false);
    const pageLimit = ref(false);
    const fetched = ref(false);
    const followLatest = ref(true);
    const activeTab = ref('home');
    const plugins = ref([]);
    const legacyLivewireOn = ref(false);
    const livewireOn = computed(() => false);
    const inertiaOn = computed(() => false);
    const observers = ref({});
    const store = ref(null);
    const configDiff = ref(null);
    const laravel = ref('');
    const shown: Array<string | null> = [];

    let pageResponse = {
        ok: true,
        status: 200,
        json: async () => ({
            requests: [makeRecord({ id: 'r1' }), makeRecord({ id: 'cleared-1' })],
            cursor: 'r1',
            truncated: false,
            laravel: '12.0'
        })
    } as unknown as Response;

    const api = useLensRecords({
        bootRequest: 'r1',
        inTab: false,
        tabAlertEnabled: () => false,
        requests,
        loaded,
        selectedRequestId,
        cursor,
        isExpired,
        pageFull,
        pageLimit,
        fetched,
        followLatest,
        activeTab,
        cleared: new Set(['cleared-1']),
        backendIds: new Set<string>(),
        plugins,
        legacyLivewireOn,
        livewireOn,
        inertiaOn,
        observers,
        store,
        configDiff,
        laravel,
        setSlowQueryMs: () => {},
        keep: () => true,
        liveApply: () => {},
        waitingJobRequests: () => [],
        applyJobUpdates: () => {},
        newestRequestId: () => 'r1',
        canFollow: () => false,
        showRequest: (id) => shown.push(id),
        api: {
            page: async () => pageResponse,
            records: async () => []
        }
    });

    const got = await api.fetchRecords();
    assert.equal(got, true);
    assert.equal(laravel.value, '12.0');
    assert.equal(cursor.value, 'r1');
    assert.deepEqual(requests.value.map((r) => r.id), ['r1']);
    assert.deepEqual(shown, ['r1']);

    api.ingestRecord(makeRecord({ id: 'limit', kind: 'limit' }));
    assert.equal(pageLimit.value, true);

    api.ingestRecord(makeRecord({ id: 'r1', status: 201 }));
    assert.equal(requests.value.length, 1);
    assert.equal(requests.value[0].status, 201);

    pageResponse = { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    assert.equal(await api.fetchRecords(), false);
    assert.equal(isExpired.value, true);
});
