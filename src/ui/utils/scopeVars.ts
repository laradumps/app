import { oneLine, stringOf, type DumpTree, type Node } from './dumpTree.ts';
import { escapeHtml } from './helpers.ts';

const PHP_VARIABLE = /^\$[A-Za-z_\x80-\uffff][A-Za-z0-9_\x80-\uffff]*$/;

export const wrapVariables = (html: string, names: string[], wrap: (name: string) => string): string => {
    const known = names.filter((name) => PHP_VARIABLE.test(name)).sort((a, b) => b.length - a.length);
    if (!known.length) return html;

    const matcher = new RegExp(
        `(${known.map((name) => name.replace(/[$]/g, '\\$&')).join('|')})(?![\\w\\x80-\\uffff])(?![^<]*>)`,
        'g'
    );

    return html.replace(matcher, wrap);
};

const scopeOf = ({ vars }: { vars?: DumpTree }) => {
    const scope = vars?.ld;

    return scope && typeof scope === 'object' && 'k' in scope && Array.isArray(scope.k) ? scope : null;
};

export const frameVars = (frame: { vars?: DumpTree }): Map<string, Node> =>
    new Map((scopeOf(frame)?.k ?? []).map(([name, value]) => [`$${name}`, value]));

export const scopeCount = (frame: { vars?: DumpTree }): { total: number; missing: number } => {
    const missing = scopeOf(frame)?.cut ?? 0;

    return { total: frameVars(frame).size + missing, missing };
};

type ShownPayload = Partial<Record<'dump' | 'model' | 'json', { variable_name?: string | null }>> & {
    dump?: { variable_type?: string; dump?: unknown };
    dump_group?: { items: { name: string }[] };
};

export const isScopeDump = (payload: ShownPayload): boolean => payload.dump?.variable_type === 'scope';

export const shownVars = (payload: ShownPayload): string[] => {
    if (isScopeDump(payload)) return [...frameVars({ vars: payload.dump?.dump as DumpTree }).keys()];

    return [
        payload.dump?.variable_name,
        payload.model?.variable_name,
        payload.json?.variable_name,
        ...(payload.dump_group?.items.map((item) => item.name) ?? [])
    ].filter((name): name is string => !!name);
};

export const LIT = 'data-lit:bg-primary/25 data-lit:text-base-content';

const SCOPE_VAR = 'underline decoration-dotted decoration-base-content/40 underline-offset-[3px]';

export const markScope = (html: string, vars: Map<string, Node>, shown: string[] = []): string =>
    wrapVariables(html, [...vars.keys()], (name) => {
        const safe = escapeHtml(name);
        const kind = shown.includes(name)
            ? `class="${SCOPE_VAR}" data-scope-shown`
            : `class="cursor-pointer ${SCOPE_VAR} hover:decoration-primary" role="button"`;

        return `<span ${kind} tabindex="0" data-scope-var="${safe}">${safe}</span>`;
    });

export const scopeText = (node: Node): string => {
    const text = stringOf(node);
    if (text === null) return node === null ? 'null' : oneLine({ ld: node });

    return `"${text}${typeof node === 'object' ? '…' : ''}"`;
};

export const varsOutsideCode = (vars: Map<string, Node>, lines: string[]): string[] => {
    const seen = new Set(lines.join('\n').match(/\$[A-Za-z_\x80-\uffff][\w\x80-\uffff]*/g) ?? []);

    return [...vars.keys()].filter((name) => !seen.has(name));
};
