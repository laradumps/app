import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');

const bundle = await build({
    stdin: {
        contents: `
            export { createPinia, setActivePinia } from 'pinia';
            export { createApp } from 'vue';
            export { useTerminalCli } from '@/composables/useTerminalCli';
            export { setZoom } from '@/composables/useZoom';
            export { useScreenStore } from '@/store/screen';
            export { useSettingsStore } from '@ui/stores/settings';
            export { useToastStore } from '@ui/stores/toast';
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

const sent: { channel: string; data: any }[] = [];
const globals = globalThis as any;
globals.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globals.document = {
    getElementById: () => null,
    createElement: () => ({}),
    documentElement: {
        setAttribute() {},
        style: { setProperty() {}, removeProperty() {} },
        classList: { add() {}, remove() {}, contains: () => false }
    }
};
globals.window = Object.assign(new EventTarget(), {
    localStorage: globals.localStorage,
    location: { search: '' },
    appZoom: { set: (factor: number) => sent.push({ channel: 'zoom', data: factor }) },
    ipcRenderer: {
        send: (channel: string, data: any) => sent.push({ channel, data }),
        on() {},
        off() {},
        once() {},
        invoke: async () => null
    }
});

const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const setup = () => {
    const pinia = app.createPinia();
    const vue = app.createApp({}).use(pinia);
    app.setActivePinia(pinia);
    const screens = app.useScreenStore();
    for (const screen_name of ['home', 'orders', 'users']) screens.add({ screen_name, visible: true });
    screens.hidden('users');
    sent.length = 0;
    const cli = vue.runWithContext(() => app.useTerminalCli());
    const toasts = () => app.useToastStore().toasts.map((toast: any) => toast.message);
    return { cli, screens, toasts };
};

test.afterEach(() => app.useToastStore().clear());

test('outside the Terminal theme every command answers in a toast', async () => {
    const { cli, screens, toasts } = setup();

    await cli.runCommand('/screen Orders');
    await cli.runCommand('/screen typo');
    await cli.runCommand('/screen users');
    assert.equal(screens.screen, 'orders');
    await cli.runCommand('/nope');

    const text = toasts().join('\n');
    assert.match(text, /Switched to #orders/);
    assert.match(text, /"typo" is not open/);
    assert.match(text, /"users" is not open/);
    assert.match(text, /Command not found "\/nope"/);
    assert.equal(cli.outputs.value.length, 0);
});

test('in the Terminal theme the answer is printed, not shown as a toast', async () => {
    const { cli, toasts } = setup();
    const settings = app.useSettingsStore();
    settings.settings.installed_themes = [{ id: '01terminal', name: 'Terminal', colors: {} }];
    settings.settings.theme = 'ld-01terminal';

    await cli.runCommand('/status');

    assert.deepEqual(toasts(), []);
    assert.equal(cli.outputs.value.at(-1).command, 'status');
});

test('/zoom changes the zoom the app saves', async () => {
    const { cli } = setup();
    app.setZoom(1.5, false);

    await cli.runCommand('/zoom in');

    assert.deepEqual(
        sent.filter(({ channel }) => channel === 'main:update-zoom-level').map(({ data }) => data),
        [1.6]
    );
});

test('/ssh opens the connection form, or Settings when nothing answers', async () => {
    const { cli } = setup();
    const actions: string[] = [];
    window.addEventListener('ld-ssh', (event: any) => {
        event.preventDefault();
        actions.push(event.detail.action);
    });

    await cli.runCommand('/ssh');

    assert.deepEqual(actions, ['add']);
});
