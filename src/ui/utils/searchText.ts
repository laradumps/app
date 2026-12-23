import { isDumpTree, type Node } from './dumpTree.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKIPPED = new Set(['variable_type', 'attachments']);

const plain = (text: string): string => text.replace(/<[^>]*>/g, ' ');

const walkTree = (node: Node, out: string[]): void => {
    if (node === null) return;
    if (typeof node !== 'object') {
        out.push(String(node));
        return;
    }
    if (node.t !== 'a' && node.t !== 'o' && node.t !== 'r') {
        out.push(node.v);
        return;
    }
    if (node.c) out.push(node.c);
    for (const [key, child] of node.k ?? []) {
        if (typeof key === 'string') out.push(node.t === 'a' ? key : key.slice(1));
        walkTree(child, out);
    }
};

const walk = (value: unknown, out: string[]): void => {
    if (value === null || value === undefined) return;
    if (typeof value === 'string') {
        out.push(value.includes('sf-dump') ? plain(value) : value);
    } else if (typeof value !== 'object') {
        out.push(String(value));
    } else if (isDumpTree(value)) {
        walkTree(value.ld, out);
    } else if (Array.isArray(value)) {
        const encoded = value.length === 2 && typeof value[1] === 'string' && UUID.test(value[1]);
        (encoded ? value.slice(0, 1) : value).forEach((item) => walk(item, out));
    } else {
        for (const [key, child] of Object.entries(value)) {
            if (SKIPPED.has(key)) continue;
            walk(key === 'html' && typeof child === 'string' ? plain(child) : child, out);
        }
    }
};

const cache = new WeakMap<object, string>();

/** Lowercase text a person can read in a dump: values, named keys and class names, one per line. */
export const searchText = (value: unknown): string => {
    const known = value !== null && typeof value === 'object' ? cache.get(value) : undefined;
    if (known !== undefined) return known;

    const out: string[] = [];
    walk(value, out);
    const text = out.join('\n').toLowerCase();
    if (value !== null && typeof value === 'object') cache.set(value, text);
    return text;
};
