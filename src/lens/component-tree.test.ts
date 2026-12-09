import assert from 'node:assert/strict';
import test from 'node:test';
import { keepPage, livewireTree, plain, reactTree, vueTree, type TreeNode } from './component-tree.ts';

const shape = (nodes: TreeNode[]): unknown[] => nodes.map((n) => [n.name, ...shape(n.children)]);

test('vue tree hoists unnamed and noise components and walks fragments', () => {
    const link = { component: { type: { __name: 'Link' }, subTree: { el: {} } } };
    const welcome = { component: { type: { __name: 'Welcome' }, subTree: { children: ['text', link, link] } } };
    const inertia = { component: { type: { name: 'Inertia' }, subTree: welcome } };
    const root = { component: { type: {}, subTree: inertia } };

    assert.deepEqual(shape(vueTree(root)), [['Welcome', ['Link'], ['Link']]]);
});

test('vue tree follows the active suspense branch', () => {
    const page = { component: { type: { __name: 'Dashboard' }, subTree: {} } };

    assert.deepEqual(shape(vueTree({ suspense: { activeBranch: page } })), [['Dashboard']]);
});

test('react tree keeps components, drops hosts and noise, and names the page fiber', () => {
    const fiber = (tag: number, type: any, child: any = null, sibling: any = null, props: any = {}) => ({
        tag,
        type,
        child,
        sibling,
        memoizedProps: props
    });
    const page = { component: 'Auth/Login', props: { errors: {}, status: null } };
    const button = fiber(5, 'button');
    const slot = fiber(11, { displayName: 'Primitive.button.Slot' }, button);
    const form = fiber(0, function InertiaForm() {}, fiber(5, 'form', slot));
    const login = fiber(0, function nm() {}, form, null, { errors: {}, status: null, key: 1 });
    const layout = fiber(0, function Yl() {}, login, null, { children: {} });
    const context = fiber(10, { displayName: 'InertiaPageContext' }, layout, null, { value: page });
    const inertia = fiber(0, function Inertia() {}, context);

    const tree = reactTree({ child: inertia });

    assert.deepEqual(shape(tree), [['Yl', ['Auth/Login', ['InertiaForm']]]]);
    assert.deepEqual([tree[0].page, tree[0].children[0].page], [false, true]);
});

test('livewire tree nests components by their wire:id ancestors', () => {
    const el = (id: string, parent: any = null, attrs: Record<string, string> = {}): any => ({
        getAttribute: (name: string) => (name === 'wire:id' ? id : (attrs[name] ?? null)),
        parentElement: parent && { closest: () => parent }
    });
    const page = el('a');
    const table = el('b', page);
    const row = el('c', table);
    const modal = el('d', null, { 'wire:snapshot': '{"memo":{"name":"modal"}}' });
    const toast = el('e', null, { 'wire:name': 'toast' });
    const names: Record<string, string> = { a: 'dashboard', b: 'users-table', c: 'user-row' };

    const tree = livewireTree({ querySelectorAll: () => [page, table, row, modal, toast] } as any, (id) => names[id]);

    assert.deepEqual(shape(tree), [['dashboard', ['users-table', ['user-row']]], ['modal'], ['toast']]);
});

test('plain makes props safe to render', () => {
    const loop: any = { name: 'loop' };
    loop.self = loop;
    const shared = { id: 1 };

    assert.deepEqual(
        plain({
            onClick: function save() {},
            icon: { $$typeof: Symbol.for('react.element'), type: function Eye() {} },
            loop,
            pair: [shared, shared],
            count: { __v_isRef: true, value: 3 }
        }),
        {
            onClick: 'ƒ save()',
            icon: '<Eye />',
            loop: { name: 'loop', self: '[Circular]' },
            pair: [{ id: 1 }, { id: 1 }],
            count: 3
        }
    );
});

test('react detail drops children and keeps state hooks only', () => {
    const effect = { memoizedState: { create() {} }, queue: null, next: null };
    const count = { memoizedState: 2, queue: { lastRenderedReducer() {} }, next: effect };
    const fiber = {
        tag: 0,
        type: function Counter() {},
        child: null,
        sibling: null,
        memoizedProps: { label: 'Clicks', children: 'x' },
        memoizedState: count
    };

    assert.deepEqual(reactTree({ child: fiber })[0].detail(), { Props: { label: 'Clicks' }, State: [2] });
});

test('vue detail keeps props and data, drops functions and components', () => {
    const instance = {
        type: { __name: 'Counter' },
        subTree: {},
        props: { label: 'Clicks' },
        data: {},
        setupState: { count: 2, increment() {}, Child: { __name: 'Child' } }
    };

    assert.deepEqual(vueTree({ component: instance })[0].detail(), { Props: { label: 'Clicks' }, State: { count: 2 } });
});

test('livewire detail unwraps snapshot tuples', () => {
    const data = { title: 'Hi', tags: [['a', 'b'], { s: 'arr' }], empty: null };
    const el: any = {
        getAttribute: (name: string) =>
            name === 'wire:id'
                ? 'x'
                : name === 'wire:snapshot'
                  ? JSON.stringify({ data, memo: { name: 'post' } })
                  : null,
        parentElement: null
    };

    const [node] = livewireTree({ querySelectorAll: () => [el] } as any, () => '');

    assert.equal(node.name, 'post');
    assert.deepEqual(node.detail(), { State: { title: 'Hi', tags: ['a', 'b'], empty: null } });
});

test('vue tree flags the deepest component holding every page prop', () => {
    const page = {
        component: { type: { __name: 'Login' }, subTree: {}, props: { status: null }, attrs: { errors: {} } }
    };
    const layout = {
        component: { type: { __name: 'AuthLayout' }, subTree: page, props: {}, attrs: { errors: {}, status: null } }
    };

    const [top] = keepPage(vueTree(layout, '0', ['errors', 'status']), 'Auth/Login');

    assert.deepEqual([top.name, top.page], ['AuthLayout', false]);
    assert.deepEqual([top.children[0].name, top.children[0].page], ['Auth/Login', true]);
});
