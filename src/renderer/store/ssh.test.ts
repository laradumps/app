import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: `
            export { createPinia, setActivePinia } from 'pinia';
            export { useSSHStore } from './ssh';
        `,
        resolveDir: import.meta.dirname
    },
    alias: { '@shared': resolve(import.meta.dirname, '../../shared') },
    bundle: true,
    write: false,
    format: 'esm',
    logLevel: 'error'
});

const globals = globalThis as any;
const storage = new Map<string, string>();
const calls: string[] = [];
globals.localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value)
};
globals.window = {
    ipcRenderer: {
        invoke: async (channel: string, configs: any[]) => {
            calls.push(channel);
            return configs.map((config) => ({ ...config, password: config.password && 'safeStorage:abc' }));
        }
    }
};
const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const open = async (connections: object[]) => {
    storage.set('ssh-connections', JSON.stringify(connections));
    calls.length = 0;
    app.setActivePinia(app.createPinia());
    app.useSSHStore();
    await new Promise((done) => setTimeout(done, 0));
    return JSON.parse(storage.get('ssh-connections')!);
};

test('a password saved in plain text by an older version is sealed on start', async () => {
    const saved = await open([
        { id: 1, name: 'shop', password: 'hunter2' },
        { id: 2, name: 'key only', password: '' }
    ]);

    assert.deepEqual(saved, [
        { id: 1, name: 'shop', password: 'safeStorage:abc' },
        { id: 2, name: 'key only', password: '' }
    ]);
});

test('sealed connections are left alone', async () => {
    await open([{ id: 1, name: 'shop', password: 'safeStorage:abc' }]);

    assert.deepEqual(calls, []);
});
