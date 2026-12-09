export type TreeNode = {
    id: string;
    name: string;
    children: TreeNode[];
    rect: () => DOMRect | null;
    detail: () => Record<string, unknown>;
    page?: boolean;
};

export const keepPage = (tree: TreeNode[], name?: string): TreeNode[] => {
    let last: TreeNode | null = null;
    const walk = (nodes: TreeNode[]) => {
        for (const node of nodes) {
            if (node.page) {
                if (last) last.page = false;
                last = node;
            }
            walk(node.children);
        }
    };
    walk(tree);
    if (last && name) (last as TreeNode).name = name;
    return tree;
};

const NOISE = /^Inertia$|^Primitive\.|\.Slot$|SlotClone$|(Context|Provider)$/;
const REACT_COMPONENT = new Set([0, 1, 11, 15]);
const REACT_HOST = new Set([5, 6, 27]);
const REACT_PORTAL = 4;

const LIMIT = 100;
const MAX_DEPTH = 6;

export function plain(value: unknown, depth = 0, path: object[] = []): unknown {
    if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}()`;
    if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
    if (value === null || typeof value !== 'object') return value;
    const v = value as any;
    if (v.__v_isRef) return plain(v.value, depth, path);
    if (v.$$typeof || v.__v_isVNode) {
        const type = v.type;
        return `<${typeof type === 'string' ? type : type?.displayName || type?.__name || type?.name || 'Element'} />`;
    }
    if (typeof v.nodeType === 'number' && typeof v.nodeName === 'string') return `<${v.nodeName.toLowerCase()}>`;
    if (v instanceof Date) return v.toISOString();
    if (path.includes(v)) return '[Circular]';
    if (depth >= MAX_DEPTH) return Array.isArray(v) ? `array(${v.length})` : 'object';
    const inner = [...path, v];
    if (Array.isArray(v)) return v.slice(0, LIMIT).map((item) => plain(item, depth + 1, inner));
    const entries = v instanceof Map ? [...v.entries()] : Object.keys(v).map((key) => [key, v[key]]);
    return Object.fromEntries(
        entries.slice(0, LIMIT).map(([key, item]) => [String(key), plain(item, depth + 1, inner)])
    );
}

const sections = (all: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
        Object.entries(all)
            .filter(([, value]) => value && typeof value === 'object' && Object.keys(value).length)
            .map(([title, value]) => [title, plain(value)])
    );

const union = (rects: DOMRect[]): DOMRect | null => {
    const seen = rects.filter((r) => r.width || r.height);
    if (!seen.length) return null;
    const left = Math.min(...seen.map((r) => r.left));
    const top = Math.min(...seen.map((r) => r.top));
    const right = Math.max(...seen.map((r) => r.right));
    const bottom = Math.max(...seen.map((r) => r.bottom));
    return new DOMRect(left, top, right - left, bottom - top);
};

const nodeRect = (node: Node): DOMRect => {
    if (node.nodeType === 1) return (node as Element).getBoundingClientRect();
    const range = document.createRange();
    range.selectNode(node);
    return range.getBoundingClientRect();
};

const vueRect = (vnode: any): DOMRect | null => {
    while (vnode?.component) vnode = vnode.component.subTree;
    const el: Node | undefined = vnode?.el;
    if (!el) return null;
    if (!vnode.anchor || vnode.anchor === el) return union([nodeRect(el)]);
    const range = document.createRange();
    range.setStartAfter(el);
    range.setEndBefore(vnode.anchor);
    return union([range.getBoundingClientRect()]);
};

export function vueTree(vnode: any, id = '0', keys: string[] = []): TreeNode[] {
    if (!vnode || typeof vnode !== 'object') return [];
    const instance = vnode.component;
    if (instance) {
        const children = vueTree(instance.subTree, `${id}>`, keys);
        const name = String(instance.type?.__name || instance.type?.name || '');
        if (!name || NOISE.test(name)) return children;
        const detail = () => {
            const state = Object.fromEntries(
                Object.entries({ ...instance.data, ...instance.setupState }).filter(
                    ([, value]) =>
                        typeof value !== 'function' && !(value && typeof value === 'object' && (value as any).__name)
                )
            );
            return sections({ Props: instance.props, State: state });
        };
        const all = { ...instance.attrs, ...instance.props };
        const page = keys.length > 0 && keys.every((key) => key in all);
        return [{ id, name, children, rect: () => vueRect(instance.subTree), detail, page }];
    }
    if (vnode.suspense) return vueTree(vnode.suspense.activeBranch, id, keys);
    return Array.isArray(vnode.children)
        ? vnode.children.flatMap((child: any, n: number) => vueTree(child, `${id}.${n}`, keys))
        : [];
}

const reactHosts = (fiber: any, out: Node[] = []): Node[] => {
    for (let child = fiber.child; child; child = child.sibling) {
        if (REACT_HOST.has(child.tag)) out.push(child.stateNode);
        else if (child.tag !== REACT_PORTAL) reactHosts(child, out);
    }
    return out;
};

const reactState = (fiber: any): unknown => {
    if (fiber.tag === 1) return fiber.stateNode?.state;
    const state: unknown[] = [];
    for (let hook = fiber.memoizedState; hook && typeof hook === 'object' && 'next' in hook; hook = hook.next)
        if (hook.queue && 'lastRenderedReducer' in hook.queue) state.push(hook.memoizedState);
    return state;
};

const fiberName = (fiber: any): string => {
    const type = fiber.type;
    return String(type?.displayName || type?.name || type?.render?.displayName || type?.render?.name || '');
};

export function reactTree(root: any): TreeNode[] {
    let page: { component: string; props: Record<string, unknown> } | null = null;

    const walk = (fiber: any, id: string): TreeNode[] => {
        const out: TreeNode[] = [];
        for (let n = 0; fiber; fiber = fiber.sibling, n++) {
            const key = `${id}.${n}`;
            const value = fiber.memoizedProps?.value;
            if (value && typeof value.component === 'string' && value.props && typeof value.props === 'object')
                page = value;
            const name = REACT_COMPONENT.has(fiber.tag) ? fiberName(fiber) : '';
            if (!name || NOISE.test(name)) {
                out.push(...walk(fiber.child, key));
                continue;
            }
            const current = fiber;
            const node: TreeNode = {
                id: key,
                name,
                children: [],
                rect: () => union(reactHosts(current).map(nodeRect)),
                detail: () => {
                    const { children: _children, ...props } = current.memoizedProps ?? {};
                    return sections({ Props: props, State: reactState(current) });
                }
            };
            const keys = page ? Object.keys(page.props) : [];
            node.page = keys.length > 0 && keys.every((k) => k in (fiber.memoizedProps ?? {}));
            node.children = walk(fiber.child, key);
            out.push(node);
        }
        return out;
    };

    const tree = walk(root?.child, '0');
    return keepPage(tree, (page as { component: string } | null)?.component);
}

export function readTree(page?: { component: string; keys: string[] }): TreeNode[] | null {
    const vue = [...document.querySelectorAll<any>('[data-v-app]')].find((el) => el.__vue_app__ && el._vnode);
    if (vue) return keepPage(vueTree(vue._vnode, '0', page?.keys ?? []), page?.component);
    for (const el of document.querySelectorAll<any>('#app, [data-page], body > *')) {
        const key = Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
        if (key) return reactTree(el[key]?.stateNode?.current);
    }
    return null;
}

const snapshot = (el: Element): any => {
    try {
        return JSON.parse(el.getAttribute('wire:snapshot') ?? '{}');
    } catch {
        return {};
    }
};

const unwrap = (value: unknown): unknown => {
    if (Array.isArray(value))
        return value.length === 2 && value[1] && typeof value[1] === 'object' && 's' in value[1]
            ? unwrap(value[0])
            : value.map(unwrap);
    if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unwrap(item)]));
    return value;
};

export function livewireTree(root: Pick<ParentNode, 'querySelectorAll'>, nameOf: (id: string) => string): TreeNode[] {
    const nodes = new Map<Element, TreeNode>();
    const top: TreeNode[] = [];
    for (const el of root.querySelectorAll('[wire\\:id]')) {
        const id = el.getAttribute('wire:id') ?? '';
        const node: TreeNode = {
            id,
            name: nameOf(id) || el.getAttribute('wire:name') || snapshot(el).memo?.name || id,
            children: [],
            rect: () => el.getBoundingClientRect(),
            detail: () => sections({ State: (el as any).__livewire?.ephemeral ?? unwrap(snapshot(el).data) })
        };
        nodes.set(el, node);
        const parent = el.parentElement?.closest('[wire\\:id]');
        ((parent && nodes.get(parent)?.children) || top).push(node);
    }
    return top;
}
