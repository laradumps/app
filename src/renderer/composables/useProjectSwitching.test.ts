import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');

const bundle = await build({
    stdin: {
        contents: `
            export { createRenderer } from 'vue';
            export { createPinia, setActivePinia } from 'pinia';
            export { useProjectSwitching } from '@/composables/useProjectSwitching';
            export { useProjectShelfStore } from '@/store/project-shelf';
            export { useCurrentProject } from '@ui/stores/current-project';
        `,
        resolveDir: src
    },
    plugins: [
        {
            name: 'i18n-stub',
            setup({ onResolve, onLoad }) {
                onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'vue-i18n', namespace: 'stub' }));
                onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
                    contents:
                        'export const useI18n = () => ({ t: (key) => key }); export const createI18n = () => ({ global: {} });'
                }));
            }
        }
    ],
    alias: { '@ui': `${src}/ui`, '@shared': `${src}/shared`, '@': `${src}/renderer` },
    define: { 'import.meta.env': '{}', __LD_PLATFORM__: '"darwin"' },
    loader: { '.vue': 'empty', '.png': 'empty', '.svg': 'empty', '.css': 'empty' },
    bundle: true,
    write: false,
    format: 'esm',
    logLevel: 'error'
});

const asked: string[] = [];
let answer = 'cancelled';
const listeners = new Map<string, (event: unknown, message: any) => void>();
const storage = new Map<string, string>();
const globals = globalThis as any;
globals.localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
};
globals.document = {
    getElementById: () => null,
    documentElement: {
        setAttribute() {},
        style: { setProperty() {}, removeProperty() {} },
        classList: { add() {}, remove() {}, contains: () => false }
    }
};
globals.window = Object.assign(new EventTarget(), {
    localStorage: globals.localStorage,
    location: { search: '' },
    ipcRenderer: {
        send() {},
        on: (channel: string, listener: any) => listeners.set(channel, listener),
        off() {},
        invoke: async (channel: string, payload: { path: string }) => {
            asked.push(`${channel} ${payload.path}`);
            return { status: answer };
        }
    }
});

const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const node = () => ({});
const renderer = app.createRenderer({ createComment: node, createText: node, createElement: node, insert() {} });

let openPath: (path: string) => Promise<void>;
let switching: any;
const current = () => app.useCurrentProject().projectInfo?.path;

beforeEach(() => {
    storage.clear();
    asked.length = 0;
    answer = 'cancelled';
    app.setActivePinia(app.createPinia());
    listeners.clear();
    renderer.createApp({ setup: () => ((switching = app.useProjectSwitching()), () => null) }).mount({});
    ({ openPath } = switching);
});

test('a project that sent dumps opens even when its laradumps.yaml cannot be found', async () => {
    app.useProjectShelfStore().owns({ application_path: '/var/www/html/' });
    await openPath('/var/www/html');
    assert.equal(current(), '/var/www/html');
    assert.deepEqual(asked, []);
});

test('a project that sent nothing is still checked, and a cancelled check keeps the current one', async () => {
    app.useProjectShelfStore().owns({ application_path: '/w/a' });
    await openPath('/w/a');
    await openPath('/w/missing');
    assert.equal(current(), '/w/a');
    assert.deepEqual(asked, ['storage.validate-project /w/missing']);
});

test('a project removed because its folder is gone leaves the rail', async () => {
    const shelf = app.useProjectShelfStore();
    shelf.take('/w/gone');
    shelf.take('/w/a');
    assert.deepEqual(shelf.rail, ['/w/gone', '/w/a']);
    answer = 'removed';
    await openPath('/w/gone');
    assert.deepEqual(shelf.rail, ['/w/a']);
});

test('a Windows folder saved with its last backslash is the same project as the one on the rail', async () => {
    const shelf = app.useProjectShelfStore();
    shelf.owns({ application_path: 'C:\\www\\shop\\' });
    shelf.owns({ application_path: 'C:\\www\\blog\\' });
    listeners.get('storage.get.reply')!(
        {},
        { api: 'C:\\www\\api\\', blog: 'C:\\www\\blog\\', shop: 'C:\\www\\shop\\' }
    );
    assert.deepEqual(
        switching.projects.value.filter(({ path }: { path: string }) => shelf.rail.includes(path)).length,
        2
    );

    await openPath('C:\\www\\shop');
    switching.removeProject({ project: 'shop', path: 'C:\\www\\shop\\' });
    listeners.get('main:dialog-choice')!({}, 0);
    assert.equal(current(), 'C:\\www\\blog');
});
