import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const listeners: Record<string, (event: unknown, args?: unknown) => void> = {};
const electron = {
    app: { getPath: () => tmpdir(), isPackaged: false },
    ipcMain: { on: (channel: string, fn: any) => (listeners[channel] = fn), handle() {} }
};

const bundle = await build({
    entryPoints: [join(import.meta.dirname, 'log-tailer.ts')],
    external: ['electron'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    logLevel: 'error',
    plugins: [
        {
            name: 'settings',
            setup(b) {
                b.onResolve({ filter: /^\.\/settings$/ }, () => ({ path: 'settings', namespace: 'stub' }));
                b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'exports.getSettings = () => ({})' }));
            }
        }
    ]
});

const nodeRequire = createRequire(import.meta.url);
const tailer: any = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(tailer, tailer.exports, (id: string) =>
    id === 'electron' ? electron : nodeRequire(id)
);

const until = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(check(), 'timed out');
};

test('an entry already on screen is not sent again when the next one arrives', async () => {
    const project = mkdtempSync(join(tmpdir(), 'ld-tail-'));
    const log = join(project, 'storage/logs/laravel.log');
    mkdirSync(join(project, 'storage/logs'), { recursive: true });
    writeFileSync(log, '[2026-12-22 10:00:00] local.INFO: first\n[2026-12-22 10:00:01] local.INFO: second\n');

    const messages: string[] = [];
    const all = () => messages.join('|');
    await tailer.exports.init({
        on() {},
        isDestroyed: () => false,
        webContents: {
            send: (channel: string, rows: any) => {
                if (channel === 'tail-log:entries') messages.push(...rows.map((row: any) => JSON.stringify(row)));
            }
        }
    });

    try {
        listeners['tail-log:start']({}, { projectPath: project });
        await until(() => all().includes('first') && all().includes('second'));
        await new Promise((r) => setTimeout(r, 300));

        messages.length = 0;
        appendFileSync(log, '[2026-12-22 10:00:02] local.ERROR: third\n#0 trace line\n');
        await until(() => all().includes('third'));

        assert.ok(all().includes('trace line'));
        assert.ok(!all().includes('second'), 'the old entry came back');
    } finally {
        listeners['tail-log:stop']({});
        rmSync(project, { recursive: true, force: true });
    }
});
