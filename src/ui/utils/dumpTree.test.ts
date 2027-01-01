import assert from 'node:assert/strict';
import test from 'node:test';
import { findMatches, findObject, isDumpTree, keyParts, oneLine, openText, renderDumpTree, toPhp, toPlain, type DumpTree } from './dumpTree.ts';

test('only Lens tree wrapper counts as a tree', () => {
    assert.equal(isDumpTree({ ld: null }), true);
    assert.equal(isDumpTree('<pre class=sf-dump>'), false);
    assert.equal(isDumpTree(null), false);
});

test('keys keep array type and object visibility', () => {
    assert.deepEqual(keyParts(0, 'a')[0], ['0', 'sf-dump-index']);
    assert.deepEqual(keyParts('name', 'a')[0], ['name', 'sf-dump-key']);
    assert.deepEqual(keyParts('#items', 'o')[0], ['#items', 'sf-dump-protected']);
    assert.deepEqual(keyParts('-secret', 'o')[0], ['-secret', 'sf-dump-private']);
    assert.deepEqual(keyParts('~closure', 'o')[0], ['closure', 'sf-dump-meta']);
});

test('hash headers', () => {
    assert.deepEqual(openText({ t: 'a', n: 3 }), ['array:3', ' [']);
    assert.deepEqual(openText({ t: 'o', c: 'App\\Job', id: 12 }), ['App\\Job', ' {#12']);
    assert.deepEqual(openText({ t: 'r', c: 'stream' }), ['resource:stream', ' {']);
});

// --- Minimal DOM: enough of Element for the renderer (no DOM library in this project) ---------------------------

class FakeEl {
    children: FakeEl[] = [];
    style: Record<string, string> = {};
    attrs: Record<string, string> = {};
    listeners: Record<string, ((e: any) => void)[]> = {};
    className = '';
    title = '';
    value = '';
    type = '';
    tabIndex = 0;
    text = '';
    tagName: string;
    ownerDocument: any;
    constructor(tagName: string, ownerDocument: any) {
        this.tagName = tagName;
        this.ownerDocument = ownerDocument;
    }
    get textContent(): string {
        return this.children.length ? this.children.map((c) => c.textContent).join('') : this.text;
    }
    set textContent(value: string) {
        this.children = [];
        this.text = value;
    }
    get classList() {
        const list = () => this.className.split(' ').filter(Boolean);
        return {
            add: (...names: string[]) => (this.className = [...new Set([...list(), ...names])].join(' ')),
            remove: (...names: string[]) => (this.className = list().filter((n) => !names.includes(n)).join(' ')),
            contains: (name: string) => list().includes(name),
            toggle: (name: string, on: boolean) => (on ? this.classList.add(name) : this.classList.remove(name))
        };
    }
    append(...nodes: FakeEl[]) {
        this.children.push(...nodes);
    }
    prepend(node: FakeEl) {
        this.children.unshift(node);
    }
    replaceChildren(...nodes: FakeEl[]) {
        this.children = nodes;
    }
    setAttribute(name: string, value: string) {
        this.attrs[name] = value;
    }
    addEventListener(name: string, fn: (e: any) => void) {
        (this.listeners[name] ??= []).push(fn);
    }
    fire(name: string, e: any = {}) {
        this.listeners[name]?.forEach((fn) => fn({ preventDefault() {}, stopPropagation() {}, key: '', ...e }));
    }
    focus() {
        this.ownerDocument.activeElement = this;
    }
    all(): FakeEl[] {
        return [this, ...this.children.flatMap((c) => c.all())];
    }
    find(cls: string): FakeEl[] {
        return this.all().filter((el) => el.classList.contains(cls));
    }
    get visible(): boolean {
        return this.style.display !== 'none';
    }
}

const mount = (tree: DumpTree, options = {}) => {
    const doc: any = { activeElement: null, createElement: (tag: string) => new FakeEl(tag, doc) };
    const root = new FakeEl('div', doc);
    const view = renderDumpTree(root as unknown as HTMLElement, tree, options);
    return { root, view, doc };
};

// array:2 [ "user" => App\User {#7 +name: "Ana" +friend: App\User {#9 +name: "Bob" +best: App\User {#7 ^} } } "tags" => ["ana", "admin"] ]
const sample: DumpTree = {
    ld: {
        t: 'a',
        n: 2,
        k: [
            [
                'user',
                {
                    t: 'o',
                    c: 'App\\User',
                    id: 7,
                    k: [
                        ['+name', 'Ana'],
                        ['+friend', { t: 'o', c: 'App\\User', id: 9, k: [['+name', 'Bob'], ['+best', { t: 'o', c: 'App\\User', id: 7, ref: 1 }]] }]
                    ]
                }
            ],
            ['tags', { t: 'a', n: 2, k: [[0, 'ana'], [1, 'admin']] }]
        ]
    }
};

test('search covers children that were never built, skipping indexes', () => {
    assert.deepEqual(
        findMatches(sample.ld, 'ANA').map((m) => `${m.path.join('.')}:${m.on}`),
        ['0.0:value', '1.0:value']
    );
    assert.equal(findMatches(sample.ld, 'name').length, 2);
    assert.equal(findMatches(sample.ld, '0').length, 0);
    assert.equal(findMatches(sample.ld, '').length, 0);
});

test('search reveals and highlights the active hit, next/previous wrap and update the counter', () => {
    const { root, view } = mount(sample);
    assert.equal(root.textContent.includes('Bob'), false, 'depth 2 is not built before a search');

    assert.equal(view.search('bob'), 1);
    const active = root.find('sf-dump-highlight-active');
    assert.equal(active.length, 1);
    assert.equal(active[0].textContent, '"Bob"');

    assert.equal(view.search('name'), 2);
    assert.equal(root.find('sf-dump-highlight-active')[0].textContent, '+name');
    assert.equal(view.next(), 2);
    assert.equal(view.next(), 1, 'wraps to the first hit');
    assert.equal(view.previous(), 2, 'wraps back to the last hit');
    assert.equal(root.find('sf-dump-highlight').length, 2, 'every built hit is marked');

    view.search('');
    assert.equal(root.find('sf-dump-highlight').length, 0);
});

test('Ctrl/Cmd+F opens the search box and Enter steps through hits', () => {
    const { root } = mount(sample);
    const pre = root.children[0];
    pre.fire('keydown', { key: 'f', metaKey: true });
    const input = root.find('sf-dump-search-input')[0];
    assert.ok(input, 'box is built on demand');
    input.value = 'name';
    pre.fire('keydown', { key: 'Enter' });
    assert.equal(root.find('sf-dump-search-count')[0].textContent, '1 of 2');
    pre.fire('keydown', { key: 'Enter' });
    assert.equal(root.find('sf-dump-search-count')[0].textContent, '2 of 2');
    pre.fire('keydown', { key: 'Escape' });
    assert.ok(root.find('sf-dump-search-wrapper')[0].classList.contains('sf-dump-search-hidden'));
});

test('Ctrl/Cmd+click on a toggle expands every level below, plain click only one', () => {
    const { root } = mount(sample);
    const rootToggle = root.find('sf-dump-toggle')[0];

    rootToggle.fire('click');
    assert.equal(rootToggle.textContent, '▸ ');
    rootToggle.fire('click', { metaKey: true });
    assert.ok(root.textContent.includes('"Bob"'), 'deepest level built');
    assert.ok(root.find('sf-dump-toggle').every((t) => t.textContent === '▾ '));

    rootToggle.fire('click', { ctrlKey: true });
    assert.ok(root.find('sf-dump-toggle').every((t) => t.textContent === '▸ '));
});

test('a ref jumps to its object and opens the way there', () => {
    assert.deepEqual(findObject(sample.ld, 7), [0]);
    assert.deepEqual(findObject(sample.ld, 9), [0, 1]);
    assert.equal(findObject(sample.ld, 42), null);

    const { root, view } = mount(sample);
    view.expandAll();
    view.expandAll(false);
    const ref = root.all().find((el) => el.title === 'Go to #7')!;
    ref.fire('click');
    const user = root.find('sf-dump-toggle')[1];
    assert.equal(user.textContent, '▾ ', 'object #7 is open after the jump');
    assert.ok(root.find('sf-dump-ref-hover').length >= 2, 'every #7 label lights up');
    assert.equal(view.jumpTo(42), null);
});

test('a ref without an id still reads as a ref, with nothing to click', () => {
    const tree: DumpTree = { ld: { t: 'o', c: 'stdClass', k: [['+self', { t: 'o', c: 'stdClass', ref: 1 }]] } };
    const { root, view } = mount(tree);
    view.expandAll();

    assert.ok(root.textContent.includes('+self: stdClass ^'));
    assert.equal(root.all().some((el) => el.title.startsWith('Go to')), false);
    assert.deepEqual(toPlain(tree.ld), { self: '*stdClass recursion*' });
});

test('long strings fold at 160 chars and a search hit unfolds them', () => {
    const long = 'x'.repeat(200) + 'needle';
    const { root, view } = mount({ ld: { t: 'a', n: 1, k: [['text', long]] } });
    const str = root.find('sf-dump-str')[0];
    assert.equal(str.textContent.includes('needle'), false);
    assert.equal(root.find('sf-dump-str-toggle')[0].title, '46 remaining characters');

    view.search('needle');
    assert.ok(str.textContent.includes('needle'));
});

test('a closed hash shows its caret before the key and a one-line preview', () => {
    const { root } = mount(sample);
    const rows = root.find('ld-children')[0].children;
    assert.equal(rows[1].children[0].className, 'sf-dump-toggle', 'caret leads the row');
    assert.equal(rows[1].textContent, '▸ tags: array:2 ["ana", "admin"]');
    assert.equal(rows[0].textContent, '▸ user: App\\User #7 {+name: "Ana", +friend: App\\User}');

    rows[1].children[0].fire('click');
    assert.equal(rows[1].find('ld-preview')[0].style.display, 'none');
});

test('a dump arrives open on its first 3 rows; the rest wait behind a "more" line', () => {
    const { root, view } = mount({ ld: { t: 'a', n: 5, k: [[0, 'a'], [1, 'b'], [2, 'c'], [3, 'd'], [4, 'needle']] } });
    const rows = root.find('ld-children')[0].children;
    const more = root.find('ld-more')[0];
    assert.deepEqual(rows.slice(0, 5).map((r) => r.style.display), ['', '', '', 'none', 'none']);
    assert.equal(more.textContent, '… 2 more');

    view.search('needle');
    assert.equal(rows[4].style.display, '', 'a hit past the first rows shows them all');
    assert.equal(more.style.display, 'none');
});

test('with `whole`, a dump arrives with every row of its first level', () => {
    const list = { t: 'a' as const, n: 4, k: [[0, 'a'], [1, 'b'], [2, 'c'], [3, 'd']] as [number, string][] };
    const { root } = mount({ ld: { t: 'a', n: 5, k: [...list.k, [4, list]] } }, { whole: true });
    const [first, second] = root.find('ld-children');

    assert.ok(first.children.slice(0, 5).every((row) => row.visible));
    assert.equal(root.find('ld-more')[0].visible, false);
    assert.equal(second.visible, false, 'the levels below stay closed');
});

test('copies: JSON and PHP built from the tree, a collapsed dump in one line', () => {
    const user = (sample.ld as any).k[0][1];
    assert.deepEqual(toPlain(sample.ld), {
        user: { name: 'Ana', friend: { name: 'Bob', best: '*App\\User #7 recursion*' } },
        tags: ['ana', 'admin']
    });
    assert.equal(toPlain({ t: 'f', v: '300.0' }), 300);
    assert.equal(
        toPhp(user),
        "/* App\\User #7 */ [\n    'name' => 'Ana',\n    'friend' => /* App\\User #9 */ [\n        'name' => 'Bob',\n        'best' => null /* App\\User #7 */,\n    ],\n]"
    );
    assert.equal(toPhp({ t: 'a', n: 2, k: [[0, "it's"], [1, { t: 'f', v: '1.5' }]] }), "[\n    'it\\'s',\n    1.5,\n]");
    assert.equal(oneLine(sample), 'array:2 {user: App\\User, tags: array:2}');
});
