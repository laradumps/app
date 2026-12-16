import assert from 'node:assert/strict';
import test from 'node:test';
import { computed, ref } from 'vue';
import type { Baseline } from '../compare.ts';
import type { RequestRecord } from '../request-tree';
import { resolveComparison, useLensBaselines } from './useLensBaselines.ts';

function makeRecord(overrides: Partial<RequestRecord> = {}): RequestRecord {
    return {
        id: 'req-2',
        kind: 'page',
        method: 'GET',
        path: '/orders',
        route_uri: 'orders',
        status: 200,
        duration_ms: 42,
        started_at: 1000,
        ...overrides
    };
}

function makeBaseline(overrides: Partial<Baseline> = {}): Baseline {
    return {
        key: 'GET /orders',
        name: 'main',
        saved_at: 1000,
        record_id: 'req-1',
        method: 'GET',
        uri: '/orders',
        action: null,
        git: null,
        cold: false,
        status: 200,
        queries: 1,
        n_plus_one: 0,
        duplicates: 0,
        duration_ms: 50,
        query_ms: 10,
        memory: 0,
        timeline: [],
        shapes: [],
        ...overrides
    };
}

test('resolveComparison returns null when baseline matches record or record is unloaded', () => {
    const rec = makeRecord({ id: 'req-1' });
    const base = makeBaseline({ record_id: 'req-1' });
    assert.equal(resolveComparison(rec, base, new Set(['req-1']), []), null);

    const rec2 = makeRecord({ id: 'req-2' });
    assert.equal(resolveComparison(rec2, base, new Set(), []), null);

    const cmp = resolveComparison(rec2, base, new Set(['req-2']), []);
    assert.ok(cmp);
    assert.equal(cmp.run.record_id, 'req-2');
});

test('useLensBaselines loads, saves with follow-up PATCH on name mismatch, renames, removes, and copies', async () => {
    const calls: Array<{ path: string; method: string; extra?: string }> = [];
    const selectedRecord = computed<RequestRecord | null>(() => makeRecord());
    const loaded = ref(new Set(['req-2']));
    const activeTab = ref('home');
    let copied = '';

    const api = useLensBaselines({
        selectedRecord,
        loaded,
        queriesForSelected: () => [],
        activeTab,
        copyText: async (text) => {
            copied = text;
        },
        lensJson: async (path, init, extra) => {
            const method = init?.method ?? 'GET';
            calls.push({ path, method, extra });
            if (method === 'GET' && path === '/baselines') {
                return { baselines: [makeBaseline()] };
            }
            if (method === 'POST') {
                return { baselines: [makeBaseline({ name: 'auto-name' })] };
            }
            if (method === 'PATCH') {
                return { baselines: [makeBaseline({ name: 'v2' })] };
            }
            if (method === 'DELETE') {
                return { baselines: [] };
            }
            if (path.startsWith('/compare/')) {
                return { markdown: '# Comparison' };
            }
            return null;
        }
    });

    await api.loadBaselines();
    assert.equal(api.baselines.value.length, 1);
    assert.ok(api.comparison.value);

    await api.saveBaseline('v2');
    assert.deepEqual(
        calls.slice(1).map((c) => `${c.method} ${c.path}`),
        ['POST /baselines', 'PATCH /baselines']
    );
    assert.equal(api.baselines.value[0].name, 'v2');

    const ok = await api.copyComparison(api.comparison.value!);
    assert.equal(ok, true);
    assert.equal(copied, '# Comparison');

    await api.removeBaseline('GET /orders');
    assert.equal(api.baselines.value.length, 0);
});
