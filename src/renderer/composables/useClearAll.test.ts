import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');

const bundle = await build({
    stdin: {
        contents: `
            export { createPinia, setActivePinia } from 'pinia';
            export { useDumpDispatch } from '@/composables/useDumpDispatch';
            export { useClearAll } from '@/composables/useClearAll';
            export { useTailLogStore } from '@/store/tail-log';
            export { usePayloadStore } from '@ui/stores/payload';
            export { useSettingsStore } from '@ui/stores/settings';
            export { useCurrentProject } from '@ui/stores/current-project';
        `,
        resolveDir: src
    },
    alias: { '@ui': `${src}/ui`, '@shared': `${src}/shared`, '@': `${src}/renderer` },
    define: { 'import.meta.env': '{}', __LD_PLATFORM__: '"darwin"' },
    loader: { '.vue': 'empty', '.png': 'empty', '.svg': 'empty', '.css': 'empty' },
    bundle: true,
    write: false,
    format: 'esm',
    logLevel: 'error'
});

const sent: string[] = [];
const storage = new Map<string, string>();
const globals = globalThis as any;
globals.localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
};
globals.document = {
    documentElement: {
        setAttribute() {},
        style: { setProperty() {}, removeProperty() {} },
        classList: { add() {}, remove() {}, contains: () => false }
    }
};
globals.window = Object.assign(new EventTarget(), {
    localStorage: globals.localStorage,
    location: { search: '' },
    ipcRenderer: { send: (channel: string) => sent.push(channel), on() {}, off() {}, invoke: async () => null }
});

const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const setup = () => {
    app.setActivePinia(app.createPinia());
    app.useSettingsStore().settings.tail_log_enabled = true;
    app.useCurrentProject().set({ project: 'shop', path: '/w/shop' });

    const tail = app.useTailLogStore();
    tail.setMeta({ filePath: '/w/shop/storage/logs/laravel.log', watching: true });
    tail.addBatch([{ log_id: 'tail-1', created_at: '2026-12-22' }]);
    app.usePayloadStore().payload = [{ id: 'a' }];
    sent.length = 0;
    return tail;
};

test('ds()->clear() empties the screens and leaves the project and the log tail alone', () => {
    const tail = setup();

    app.useDumpDispatch({}).DUMP_HANDLERS.clear({}, { content: { id: 'c' } });

    assert.equal(app.usePayloadStore().payload.length, 0);
    assert.deepEqual(tail.entries, {});
    assert.equal(tail.watching, true);
    assert.equal(tail.filePath, '/w/shop/storage/logs/laravel.log');
    assert.deepEqual(sent, ['badge-icon.increment']);
});

test('the full clear still loads the project and the log tail again', () => {
    const tail = setup();

    app.useClearAll().clear('/w/shop');

    assert.deepEqual(tail.entries, {});
    assert.deepEqual(sent.sort(), ['badge-icon.increment', 'storage.get', 'tail-log:start']);
});
