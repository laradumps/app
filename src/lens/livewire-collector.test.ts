import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { collectLivewire, unwrap, type LivewireEntry } from './livewire-collector.ts';

const snapshot = (id: string, data: Record<string, unknown>) =>
    JSON.stringify({ data, memo: { id, name: 'orders.table', errors: { search: ['Too short'] } }, checksum: 'x' });

const fakeLivewire = () => {
    const hooks: Record<string, (arg: any) => void> = {};
    return { hooks, hook: (name: string, fn: (arg: any) => void) => (hooks[name] = fn) };
};

test('unwrap turns Livewire tuples into plain values and models into Class#key', () => {
    assert.deepEqual(
        unwrap({
            tags: [['a', 'b'], { s: 'arr' }],
            user: [null, { class: 'App\\Models\\User', key: 4, s: 'mdl' }],
            n: 1
        }),
        {
            tags: ['a', 'b'],
            user: 'App\\Models\\User#4',
            n: 1
        }
    );
});

test('a message becomes one entry with changes, state and the request id of its response', () => {
    let intercept: (arg: any) => void = () => {};
    const livewire = { ...fakeLivewire(), interceptMessage: (fn: (arg: any) => void) => (intercept = fn) };
    const seen: LivewireEntry[] = [];
    const entries = collectLivewire(livewire, (entry) => seen.push(entry));

    let respond: (arg: any) => void = () => {};
    livewire.hooks.request({
        payload: JSON.stringify({ components: [{ snapshot: snapshot('c1', { search: '', page: 1 }) }] }),
        respond: (fn: (arg: any) => void) => (respond = fn)
    });

    let succeed: (arg: any) => void = () => {};
    intercept({
        message: {
            component: { id: 'c1', name: 'orders.table' },
            payload: {
                snapshot: snapshot('c1', { search: '', page: 1 }),
                updates: { search: 'ab' },
                calls: [{ method: 'next', params: [2], metadata: {} }]
            }
        },
        onSuccess: (fn: (arg: any) => void) => (succeed = fn)
    });

    respond({ response: { headers: new Headers({ 'X-LaraDumps-Request': 'req1' }) } });
    succeed({
        payload: { snapshot: snapshot('c1', { search: 'ab', page: 2 }), effects: { dispatches: [{ name: 'saved' }] } }
    });

    assert.equal(seen.length, 1);
    assert.equal(entries.length, 1);
    const [entry] = seen;
    assert.equal(entry.id, 'c1');
    assert.equal(entry.request, 'req1');
    assert.deepEqual(entry.changes, { search: ['', 'ab'], page: [1, 2] });
    assert.deepEqual(entry.state, { search: 'ab', page: 2 });
    assert.deepEqual(entry.calls, [{ method: 'next', params: [2] }]);
    assert.deepEqual(entry.updates, { search: 'ab' });
    assert.deepEqual(entry.dispatches, [{ name: 'saved' }]);
    assert.deepEqual(entry.errors, { search: ['Too short'] });
});

test('a message read on success, before the morph, without the header leaves the request empty', () => {
    const livewire = { ...fakeLivewire(), interceptMessage: (fn: (arg: any) => void) => (intercept = fn) };
    let intercept: (arg: any) => void = () => {};
    const seen: LivewireEntry[] = [];
    collectLivewire(livewire, (entry) => seen.push(entry));

    const parsed = JSON.parse(snapshot('c2', { qty: 2 }));
    intercept({
        message: {
            component: { id: 'c2', name: 'cart' },
            payload: { snapshot: snapshot('c2', { qty: 1 }), updates: { qty: 2 }, calls: [] }
        },
        onSuccess: (fn: (arg: any) => void) => fn({ payload: { snapshot: parsed, effects: {} } })
    });

    assert.equal(seen[0].request, null);
    assert.deepEqual(seen[0].changes, { qty: [1, 2] });
    assert.equal(seen[0].size, JSON.stringify(parsed).length);
});

test('components already on the page and those that start later are recorded once as mounts of the page request', () => {
    const livewire = {
        ...fakeLivewire(),
        all: () => [{ id: 'c1', name: 'orders.table', snapshotEncoded: snapshot('c1', { search: '' }) }]
    };
    const seen: LivewireEntry[] = [];
    collectLivewire(
        livewire,
        (entry) => seen.push(entry),
        () => 'page1'
    );

    livewire.hooks['component.init']({
        component: { id: 'c1', name: 'orders.table', snapshotEncoded: snapshot('c1', { search: '' }) }
    });
    livewire.hooks['component.init']({
        component: { id: 'c2', name: 'cart', snapshot: JSON.parse(snapshot('c2', { qty: 1 })) }
    });

    assert.deepEqual(
        seen.map((entry) => [
            entry.id,
            entry.name,
            entry.mount,
            entry.request,
            entry.state,
            entry.changes,
            entry.calls
        ]),
        [
            ['c1', 'orders.table', true, 'page1', { search: '' }, {}, []],
            ['c2', 'cart', true, 'page1', { qty: 1 }, {}, []]
        ]
    );
});

test('LensApp replays the queued Livewire and Inertia entries on mount instead of parking them', () => {
    const source = readFileSync(new URL('./LensApp.vue', import.meta.url), 'utf8');
    assert.match(source, /for \(const entry of window\.__laradumpsLensLivewire \?\? \[\]\) liveLivewire\(entry\)/);
    assert.match(source, /for \(const entry of window\.__laradumpsLensInertia \?\? \[\]\) liveInertia\(entry\)/);
});
