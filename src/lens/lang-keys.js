import { dirname, resolve } from 'path';
import { existsSync, readFileSync, statSync } from 'fs';

const resolveImport = (src, from, spec) => {
    const base = spec.startsWith('@ui/')
        ? resolve(src, 'ui', spec.slice(4))
        : spec.startsWith('@shared/')
          ? resolve(src, 'shared', spec.slice(8))
          : spec.startsWith('.')
            ? resolve(dirname(from), spec)
            : null;
    if (!base) return null;
    return (
        ['', '.ts', '.js', '.vue', '/index.ts', '/index.js']
            .map((ext) => base + ext)
            .find((file) => existsSync(file) && statSync(file).isFile()) ?? null
    );
};

export const lensSources = (entry, src) => {
    const langDir = resolve(src, 'ui/lang');
    const seen = new Set();
    const queue = [entry];
    while (queue.length) {
        const file = queue.pop();
        if (seen.has(file) || file.startsWith(langDir) || /\.test\.ts$/.test(file)) continue;
        seen.add(file);
        const code = readFileSync(file, 'utf8');
        for (const [, spec] of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
            const next = resolveImport(src, file, spec);
            if (next && /\.(ts|js|vue)$/.test(next)) queue.push(next);
        }
    }
    return [...seen];
};

export const pickLangKeys = (messages, sources) => {
    const literals = new Set();
    const prefixes = new Set();
    for (const code of sources) {
        for (const [, text] of code.matchAll(/['"`]([A-Za-z0-9_.]+)['"`]/g)) literals.add(text);
        for (const [, prefix] of code.matchAll(/`([A-Za-z0-9_.]+\.)\$\{/g)) prefixes.add(prefix);
    }
    const walk = (node, path) => {
        if (
            (typeof node === 'string' && literals.has(path)) ||
            [...prefixes].some((prefix) => `${path}.`.startsWith(prefix))
        )
            return node;
        if (!node || typeof node !== 'object') return undefined;
        const out = {};
        for (const [key, value] of Object.entries(node)) {
            const kept = walk(value, path ? `${path}.${key}` : key);
            if (kept !== undefined) out[key] = kept;
        }
        return Object.keys(out).length ? out : undefined;
    };
    return walk(messages, '') ?? {};
};
