// Renders the compact dump tree (laradumps-core Actions/DumpTree.php) in place of sf-dump HTML, with the same
// behaviour sf-dump.js had: Ctrl/Cmd+click expands all, refs jump to their object, Ctrl/Cmd+F / F3 searches,
// long strings fold at 160 chars. Children are built on first expand, so a deep value costs nothing until opened.

type Hash = {
    t: 'a' | 'o' | 'r';
    c?: string;
    n?: number;
    id?: number;
    ref?: 1;
    cut?: number;
    k?: [string | number, Node][];
};
type Leaf = { t: 'f' | 'c' | 's'; v: string; bin?: 1; cut?: number };
export type Node = null | boolean | number | string | Hash | Leaf;
export type DumpTree = { ld: Node };

export const isDumpTree = (value: unknown): value is DumpTree =>
    value !== null && typeof value === 'object' && 'ld' in value;

const VISIBILITY: Record<string, string> = { '+': 'public', '#': 'protected', '-': 'private', '~': 'meta' };

/** [text, sf-dump class] parts for a key; object keys carry their visibility sigil. PHP casts numeric string keys
 * to int, so an array key needs no quotes to tell "1" from 1. */
export const keyParts = (key: string | number, parent: Hash['t']): [string, string][] => {
    if (parent === 'a') return [[String(key), typeof key === 'number' ? 'sf-dump-index' : 'sf-dump-key'], [': ', '']];
    const sigil = String(key)[0];
    const name = String(key).slice(1);

    return [
        [sigil === '~' ? name : sigil + name, `sf-dump-${VISIBILITY[sigil] ?? 'public'}`],
        [': ', '']
    ];
};

/** Opening text of a hash, e.g. `App\Jobs\Send {#12`, `array:3 [`, `resource:stream {`. */
export const openText = (node: Hash): [string, string] => {
    if (node.t === 'a') return [`array:${node.n ?? 0}`, ' ['];
    const id = node.id ? `#${node.id}` : '';
    return [node.t === 'r' ? `resource:${node.c}` : String(node.c), ` {${id}`];
};

const STR_MAX = 160;

const isHash = (node: Node): node is Hash =>
    node !== null && typeof node === 'object' && (node.t === 'a' || node.t === 'o' || node.t === 'r');

export const stringOf = (node: Node): string | null =>
    typeof node === 'string' ? node : node !== null && typeof node === 'object' && node.t === 's' ? node.v : null;

/** One-line text of a value for the preview of a closed hash. */
const short = (node: Node): string => {
    const s = stringOf(node);
    if (s !== null) return JSON.stringify(s.length > 24 ? `${s.slice(0, 24)}…` : s);
    if (isHash(node)) return openText(node)[0];
    return node !== null && typeof node === 'object' ? node.v : String(node);
};

/** What a closed hash holds, e.g. `["a", "b"]` or `{id: 1, name: "Ana", …}`: the first 3 entries. */
const hashPreview = (node: Hash): string => {
    const k = node.k ?? [];
    const list = node.t === 'a' && k.every(([key], i) => key === i);
    const items = k.slice(0, 3).map(([key, child]) => (list ? short(child) : `${keyParts(key, node.t)[0][0]}: ${short(child)}`));
    const more = k.length > 3 || node.cut ? ', …' : '';
    return list ? `[${items.join(', ')}${more}]` : `{${items.join(', ')}${more}}`;
};

/** A search hit: child indexes from the root down, on the key or on the (string) value. */
export type Match = { path: number[]; on: 'key' | 'value' };

/** Same spans sf-dump searched: strings and named keys (not numeric indexes, not meta), case-insensitive. */
export function findMatches(root: Node, query: string): Match[] {
    const q = query.toLowerCase();
    const out: Match[] = [];
    if (!q) return out;

    const walk = (node: Node, path: number[]) => {
        if (stringOf(node)?.toLowerCase().includes(q)) out.push({ path, on: 'value' });
        if (!isHash(node)) return;
        node.k?.forEach(([key, child], i) => {
            const childPath = [...path, i];
            const [text, cls] = keyParts(key, node.t)[0];
            if (cls !== 'sf-dump-index' && cls !== 'sf-dump-meta' && text.toLowerCase().includes(q)) {
                out.push({ path: childPath, on: 'key' });
            }
            walk(child, childPath);
        });
    };
    walk(root, []);

    return out;
}

/** Path to the object a `ref` points at: the first hash with that handle that is not itself a ref. */
export function findObject(root: Node, id: number): number[] | null {
    const walk = (node: Node, path: number[]): number[] | null => {
        if (!isHash(node)) return null;
        if (node.id === id && !node.ref) return path;
        for (let i = 0; i < (node.k?.length ?? 0); i++) {
            const found = walk(node.k![i][1], [...path, i]);
            if (found) return found;
        }
        return null;
    };
    return walk(root, []);
}

export type DumpView = {
    /** Runs a search over the whole tree (built or not) and reveals the first hit; returns the hit count. */
    search(query: string): number;
    next(): number;
    previous(): number;
    /** Opens (or closes) every level, like Ctrl/Cmd+click on the root toggle. */
    expandAll(open?: boolean): void;
    /** Reveals and highlights the object with this handle; null when it is not in this dump. */
    jumpTo(id: number): HTMLElement | null;
};

type Ctrl = { depth: number; open: boolean; rows: { key: HTMLElement; value: HTMLElement }[]; set(open: boolean, peek?: boolean): void };

/** Rows a dump shows when it arrives; the rest wait behind a `… N more` line. */
const PEEK = 3;

export function renderDumpTree(el: HTMLElement, tree: DumpTree, options: { search?: boolean; whole?: boolean } = {}): DumpView {
    const doc = el.ownerDocument;
    const ctrls = new Map<Hash, Ctrl>();
    // The caret of an open-able hash goes before its key in the parent row (or first, at the root).
    const toggles = new WeakMap<HTMLElement, HTMLElement>();
    const idLabels = new Map<number, HTMLElement[]>();
    const expandString = new WeakMap<HTMLElement, () => void>();
    const modKey = /mac/i.test(globalThis.navigator?.platform ?? '') ? 'Cmd' : 'Ctrl';

    const span = (text: string, cls = '') => {
        const s = doc.createElement('span');
        if (cls) s.className = cls;
        s.textContent = text;
        return s;
    };

    const button = (text: string, cls: string, title: string, onClick: (e: MouseEvent) => void) => {
        const a = doc.createElement('a');
        a.className = cls;
        a.setAttribute('role', 'button');
        a.tabIndex = 0;
        a.title = title;
        a.textContent = text;
        a.addEventListener('click', (e: MouseEvent) => {
            e.preventDefault?.();
            onClick(e);
        });
        a.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation?.();
                onClick(e as unknown as MouseEvent);
            }
        });
        return a;
    };

    // Long strings show the first 160 chars, like sf-dump's maxStringLength.
    const str = (text: string, prefix: string) => {
        const s = span(`${prefix}"${text}"`, 'sf-dump-str');
        if (text.length <= STR_MAX) return s;
        const body = span('');
        let open = false;
        const toggle = button('', 'sf-dump-ref sf-dump-str-toggle', '', () => set(!open));
        const set = (value: boolean) => {
            open = value;
            body.textContent = open ? `${prefix}"${text}"` : `${prefix}"${text.slice(0, STR_MAX)}…"`;
            toggle.textContent = open ? ' ◀' : ' ▶';
            toggle.title = open ? 'Collapse' : `${text.length - STR_MAX} remaining characters`;
        };
        set(false);
        s.replaceChildren(body, toggle);
        expandString.set(s, () => set(true));
        return s;
    };

    const hover = (id: number, on: boolean) => idLabels.get(id)?.forEach((label) => label.classList.toggle('sf-dump-ref-hover', on));

    const markId = (id: number | undefined, label: HTMLElement) => {
        if (!id) return;
        idLabels.set(id, [...(idLabels.get(id) ?? []), label]);
        label.addEventListener('mouseenter', () => hover(id, true));
        label.addEventListener('mouseleave', () => hover(id, false));
    };

    const value = (node: Node, depth: number): HTMLElement => {
        if (node === null) return span('null', 'sf-dump-const');
        if (typeof node === 'boolean') return span(String(node), 'sf-dump-const');
        if (typeof node === 'number') return span(String(node), 'sf-dump-num');
        if (typeof node === 'string') return str(node, '');
        if (node.t === 'f') return span(node.v, 'sf-dump-num');
        if (node.t === 'c') return span(node.v, 'sf-dump-const');
        if (node.t === 's') {
            const s = str(node.v, node.bin ? 'b' : '');
            if (node.cut) s.append(span(`…${node.cut}`, 'sf-dump-ref'));
            return s;
        }
        return hash(node as Hash, depth);
    };

    /** Opens a hash and, with `deep`, every level below it (Ctrl/Cmd+click). */
    const setDeep = (node: Hash, open: boolean, deep: boolean) => {
        const ctrl = ctrls.get(node);
        if (!ctrl) return;
        ctrl.set(open);
        if (deep) node.k?.forEach(([, child]) => isHash(child) && setDeep(child, open, true));
    };

    const clearSelection = () => {
        try {
            doc.getSelection?.()?.removeAllRanges();
        } catch {
            /* selection API not available */
        }
    };

    const hash = (node: Hash, depth: number): HTMLElement => {
        const wrap = doc.createElement('span');
        wrap.className = 'ld-hash';
        const note = span(openText(node)[0], 'sf-dump-note');
        wrap.append(note);
        const handle = node.id ? span(` #${node.id}`, 'sf-dump-ref') : note;
        if (handle !== note) wrap.append(handle);
        markId(node.id, handle);

        const tail = node.cut ? ` …${node.cut}` : '';
        if (node.ref && node.id) {
            const id = node.id;
            wrap.append(button(' ^', 'sf-dump-ref', `Go to #${id}`, () => jumpTo(id)), span(tail, 'sf-dump-ref'));
            return wrap;
        }
        if (node.ref) {
            wrap.append(span(` ^${tail}`, 'sf-dump-ref'));
            return wrap;
        }
        if (!node.k?.length) {
            wrap.append(span(`${node.t === 'a' ? ' []' : ' {}'}${tail}`, 'sf-dump-ref'));
            return wrap;
        }

        const preview = span(` ${hashPreview(node)}`, 'ld-preview');
        const body = doc.createElement('div');
        body.className = 'ld-children';
        let built = false;
        const rowEls: HTMLElement[] = [];
        let cutEl: HTMLElement | null = null;
        let more: HTMLElement | null = null;
        const ctrl: Ctrl = {
            depth,
            open: false,
            rows: [],
            set(isOpen: boolean, peek = false) {
                if (isOpen && !built) {
                    built = true;
                    for (const [key, child] of node.k!) {
                        const row = doc.createElement('div');
                        const parts = keyParts(key, node.t).map(([text, cls]) => span(text, cls));
                        const childEl = value(child, depth + 1);
                        row.append(toggles.get(childEl) ?? span('  ', 'ld-caret-space'), ...parts, childEl);
                        ctrl.rows.push({ key: parts[0], value: childEl });
                        rowEls.push(row);
                        body.append(row);
                    }
                    if (node.cut) body.append((cutEl = span(`…${node.cut}`, 'sf-dump-ref')));
                    if (rowEls.length > PEEK) {
                        more = button(`… ${rowEls.length - PEEK} more`, 'ld-preview ld-more', 'Show all', () => ctrl.set(true));
                        body.append(more);
                    }
                }
                const clip = isOpen && peek && more !== null;
                rowEls.forEach((row, i) => (row.style.display = clip && i >= PEEK ? 'none' : ''));
                if (cutEl) cutEl.style.display = clip ? 'none' : '';
                if (more) more.style.display = clip ? '' : 'none';
                ctrl.open = isOpen;
                body.style.display = isOpen ? '' : 'none';
                preview.style.display = isOpen ? 'none' : '';
                toggle.textContent = isOpen ? '▾ ' : '▸ ';
                toggle.setAttribute('aria-expanded', String(isOpen));
            }
        };
        ctrls.set(node, ctrl);

        const flip = (e: MouseEvent) => {
            setDeep(node, !ctrl.open, !!(e.ctrlKey || e.metaKey));
            clearSelection();
        };
        const toggle = button('', 'sf-dump-toggle', `[${modKey}+click] Expand all children`, flip);
        // sf-dump also toggles when the class name / array header is clicked.
        note.addEventListener('click', flip);
        note.style.cursor = 'pointer';
        // Only the first level open, and only its first rows unless `whole`.
        ctrl.set(depth === 0, !options.whole);

        toggles.set(wrap, toggle);
        wrap.append(preview, body);
        return wrap;
    };

    const pre = doc.createElement('pre');
    pre.className = 'sf-dump';
    pre.tabIndex = 0;
    const rootEl = value(tree.ld, 0);
    const rootToggle = toggles.get(rootEl);
    if (rootToggle) rootEl.prepend(rootToggle);
    pre.append(rootEl);
    el.replaceChildren(pre);

    /** Element of a path; `open` builds and expands the hashes on the way, otherwise null when not built. */
    const locate = (path: number[], on: Match['on'], open: boolean): HTMLElement | null => {
        let node = tree.ld;
        let found: HTMLElement = rootEl;
        for (let i = 0; i < path.length; i++) {
            const ctrl = isHash(node) ? ctrls.get(node) : undefined;
            if (!ctrl || (!open && !ctrl.open)) return null;
            if (open) ctrl.set(true);
            const row = ctrl.rows[path[i]];
            node = (node as Hash).k![path[i]][1];
            found = on === 'key' && i === path.length - 1 ? row.key : row.value;
        }
        return found;
    };

    const collapseToDefault = () => ctrls.forEach((ctrl) => ctrl.open !== (ctrl.depth === 0) && ctrl.set(ctrl.depth === 0));

    let matches: Match[] = [];
    let index = 0;
    let marked: HTMLElement[] = [];
    let counter: HTMLElement | null = null;

    const unmark = () => {
        marked.forEach((m) => m.classList.remove('sf-dump-highlight', 'sf-dump-highlight-active'));
        marked = [];
    };

    const show = (): number => {
        unmark();
        collapseToDefault();
        const current = matches[index];
        const active = current ? locate(current.path, current.on, true) : null;
        if (active && current.on === 'value') expandString.get(active)?.();
        for (const match of matches) {
            const hit = match === current ? active : locate(match.path, match.on, false);
            if (hit) {
                hit.classList.add('sf-dump-highlight');
                marked.push(hit);
            }
        }
        active?.classList.add('sf-dump-highlight-active');
        active?.scrollIntoView?.({ block: 'nearest' });
        if (counter) counter.textContent = `${matches.length ? index + 1 : 0} of ${matches.length}`;
        return matches.length ? index + 1 : 0;
    };

    const jumpTo = (id: number): HTMLElement | null => {
        const path = findObject(tree.ld, id);
        if (!path) return null;
        const target = locate(path, 'value', true);
        if (!target) return null;
        // Open the object itself too, so the jump lands on its contents.
        ctrls.get(path.reduce((n: Node, i) => (n as Hash).k![i][1], tree.ld) as Hash)?.set(true);
        hover(id, true);
        setTimeout(() => hover(id, false), 1200);
        target.scrollIntoView?.({ block: 'nearest' });
        return target;
    };

    let lastQuery = '';
    const view: DumpView = {
        search(query: string) {
            lastQuery = query;
            matches = findMatches(tree.ld, query);
            index = 0;
            show();
            return matches.length;
        },
        next() {
            if (matches.length) index = (index + 1) % matches.length;
            return show();
        },
        previous() {
            if (matches.length) index = (index - 1 + matches.length) % matches.length;
            return show();
        },
        expandAll(open = true) {
            if (isHash(tree.ld)) setDeep(tree.ld, open, true);
        },
        jumpTo
    };

    if (options.search === false) return view;

    // The search box is built on first Ctrl/Cmd+F or F3: most dumps are never searched.
    let box: { wrap: HTMLElement; input: HTMLInputElement } | null = null;
    const isOpen = () => !!box && !box.wrap.classList.contains('sf-dump-search-hidden');

    const openSearch = () => {
        if (!box) {
            const wrap = doc.createElement('div');
            wrap.className = 'sf-dump-search-wrapper';
            const input = doc.createElement('input');
            input.type = 'text';
            input.className = 'input input-xs sf-dump-search-input';
            counter = span('0 of 0', 'sf-dump-search-count');
            let timer: ReturnType<typeof setTimeout> | undefined;
            input.addEventListener('keyup', () => {
                if (input.value === lastQuery) return;
                clearTimeout(timer);
                timer = setTimeout(() => view.search(input.value), 300);
            });
            const step = (forward: boolean) => () => {
                forward ? view.next() : view.previous();
                input.focus();
            };
            const prev = button('▲', 'sf-dump-search-input-previous', 'Previous', step(false));
            const next = button('▼', 'sf-dump-search-input-next', 'Next', step(true));
            prev.tabIndex = next.tabIndex = -1;
            wrap.append(input, counter, prev, next);
            pre.prepend(wrap);
            box = { wrap, input };
        }
        box.wrap.classList.remove('sf-dump-search-hidden');
        box.input.focus();
    };

    pre.addEventListener('keydown', (e: KeyboardEvent) => {
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if ((key === 'f3' && !isOpen()) || (mod && key === 'f')) {
            // Ctrl/Cmd+F inside the box falls through to the browser's own search, as in sf-dump.
            if (key === 'f' && box && doc.activeElement === box.input) return;
            e.preventDefault();
            openSearch();
            return;
        }
        if (!isOpen() || !box) return;
        if (key === 'escape') {
            e.preventDefault();
            box.wrap.classList.add('sf-dump-search-hidden');
            box.input.value = '';
            view.search('');
            pre.focus();
        } else if ((mod && key === 'g') || key === 'enter' || key === 'f3') {
            e.preventDefault();
            // Enter before the debounce fired searches the new text instead of stepping the old hits.
            if (box.input.value !== lastQuery) view.search(box.input.value);
            else e.shiftKey ? view.previous() : view.next();
        }
    });

    return view;
}

/** One-line text of a body value for list rows and search: scalars as is, trees as their opening (`array:3 […]`). */
export const previewText = (value: unknown): string => {
    const node: unknown = isDumpTree(value) ? value.ld : value;
    if (node === null || node === undefined) return '';
    if (typeof node !== 'object') return String(node);
    const string = stringOf(node as Node);
    if (string !== null) return string;
    if (isHash(node as Node)) {
        const [head, open] = openText(node as Hash);
        return `${head}${open}…${open.trim() === '[' ? ']' : '}'}`;
    }
    if ('v' in node) return String((node as Leaf).v);
    return JSON.stringify(node);
};

/** One line for a collapsed dump: `array:41 {id: 1, status: "Active", …}`, or the scalar itself. */
export const oneLine = (value: unknown): string => {
    const node: unknown = isDumpTree(value) ? value.ld : value;
    if (node !== null && typeof node === 'object' && isHash(node as Node)) {
        const hash = node as Hash;
        return hash.ref || !hash.k?.length ? openText(hash)[0] : `${openText(hash)[0]} ${hashPreview(hash)}`;
    }
    return previewText(value);
};

const isList = (node: Hash) => node.t === 'a' && (node.k ?? []).every(([key], i) => key === i);
// Object keys carry a visibility sigil (+ # - ~); copies use the bare property name.
const propName = (key: string | number, parent: Hash) => (parent.t === 'a' ? key : String(key).slice(1));

/** The value as plain JS for a JSON copy: lists as arrays, maps and objects as objects. A ref (recursion) becomes
 * a note, since JSON cannot point back. */
export const toPlain = (node: Node): unknown => {
    if (node === null || typeof node !== 'object') return node;
    if (!isHash(node)) return node.t === 'f' ? Number(node.v) : node.v;
    if (node.ref) return `*${openText(node)[0]}${node.id ? ` #${node.id}` : ''} recursion*`;
    const k = node.k ?? [];
    if (isList(node)) return k.map(([, child]) => toPlain(child));
    return Object.fromEntries(k.map(([key, child]) => [propName(key, node), toPlain(child)]));
};

const phpString = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** The value as a PHP literal: short arrays, objects as the array of their properties after a class comment. */
export const toPhp = (node: Node, indent = ''): string => {
    if (node === null) return 'null';
    if (typeof node === 'string') return phpString(node);
    if (typeof node !== 'object') return String(node);
    if (!isHash(node)) return node.t === 's' ? phpString(node.v) : node.v;
    const head = node.t === 'a' ? '' : `/* ${openText(node)[0]}${node.id ? ` #${node.id}` : ''} */ `;
    if (node.ref) return `null ${head.trim()}`;
    const k = node.k ?? [];
    if (!k.length) return `${head}[]`;
    const inner = `${indent}    `;
    const list = isList(node);
    const rows = k.map(([key, child]) => {
        const name = propName(key, node);
        return `${inner}${list ? '' : `${typeof name === 'number' ? name : phpString(name)} => `}${toPhp(child, inner)},`;
    });
    if (node.cut) rows.push(`${inner}// … ${node.cut} more`);
    return `${head}[\n${rows.join('\n')}\n${indent}]`;
};
