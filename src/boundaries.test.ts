import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const SRC = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED: Record<string, string[]> = {
    shared: [],
    main: ['shared', 'mcp-server'],
    preload: ['shared'],
    'mcp-server': ['shared'],
    ui: ['shared'],
    renderer: ['ui', 'shared', 'img'],
    lens: ['ui', 'shared', 'img'],
    viewer: ['ui', 'shared', 'img']
};

const EXCEPTIONS: Record<string, string[]> = {
    renderer: [
        'lens/record-data.ts',
        'lens/records.ts',
        'lens/tabs/JobsTab.vue',
        'lens/components/MailView.vue',
        'lens/components/BrainView.vue',
        'lens/tabs/HttpTab.vue',
        'lens/http-calls.ts',
        'lens/tabs/QueriesTab.vue',
        'lens/RequestPicker.vue',
        'lens/RequestList.vue',
        'lens/query-stats.ts',
        'lens/request-tree.ts'
    ]
};

const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(full);
        return /\.(ts|js|vue)$/.test(entry.name) && !/\.test\.(ts|js)$/.test(entry.name) ? [full] : [];
    });

const IMPORT =
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:([^'";]*?)\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

const typeOnly = (typeKeyword: string | undefined, clause: string | undefined): boolean => {
    if (typeKeyword) return true;
    const names = clause?.match(/^\{([^}]*)\}$/)?.[1];
    return names !== undefined && names.split(',').every((name) => !name.trim() || name.trim().startsWith('type '));
};

const resolve = (spec: string, from: string): string | null => {
    if (spec.startsWith('@ui/')) return path.join(SRC, 'ui', spec.slice(4));
    if (spec.startsWith('@shared/')) return path.join(SRC, 'shared', spec.slice(8));
    if (spec.startsWith('@/')) return path.join(SRC, 'renderer', spec.slice(2));
    if (spec.startsWith('.')) return path.resolve(path.dirname(from), spec);
    return null;
};

const areaOf = (file: string): string => path.relative(SRC, file).split(path.sep)[0];

test('each area imports only from the areas it may depend on', () => {
    const broken: string[] = [];
    for (const file of files(SRC)) {
        const from = areaOf(file);
        if (!(from in ALLOWED)) continue;
        for (const match of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
            const spec = match[3] ?? match[4];
            if (match[3] && typeOnly(match[1], match[2])) continue;
            const target = resolve(spec, file);
            if (!target) continue;
            const to = areaOf(target);
            const relTarget = path
                .relative(SRC, target)
                .replaceAll(path.sep, '/')
                .replace(/\.(ts|js|vue)$/, '');
            const allowed =
                to === from ||
                ALLOWED[from].includes(to) ||
                (EXCEPTIONS[from] ?? []).some((item) => item.replace(/\.(ts|js|vue)$/, '') === relTarget);
            if (!allowed) broken.push(`${path.relative(SRC, file)} -> ${spec}`);
        }
    }
    assert.deepEqual(broken, []);
});

test('every import, types included, points at a file', () => {
    const endings = ['', '.ts', '.js', '.vue', '.d.ts', '/index.ts', '/index.js'];
    const isFile = (target: string) =>
        endings.some((ending) => fs.statSync(target + ending, { throwIfNoEntry: false })?.isFile());
    const missing: string[] = [];
    for (const file of files(SRC)) {
        for (const match of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
            const spec = match[3] ?? match[4];
            const target = resolve(spec.replace(/\?.*$/, ''), file);
            if (target && !isFile(target) && !isFile(target.replace(/\.js$/, ''))) {
                missing.push(`${path.relative(SRC, file)} -> ${spec}`);
            }
        }
    }
    assert.deepEqual(missing, []);
});

test('each window gets its own webPreferences, since Electron writes the window background into the object', () => {
    const shared = files(path.join(SRC, 'main')).filter((file) =>
        /webPreferences:\s*[\w$.]+\s*[,}\n]/.test(fs.readFileSync(file, 'utf8'))
    );
    assert.deepEqual(
        shared.map((file) => path.relative(SRC, file)),
        []
    );
});
