import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');

const bundle = await build({
    stdin: {
        contents: `
            export { createPinia, setActivePinia } from 'pinia';
            export { useScreenNavigation } from '@/composables/useScreenNavigation';
            export { useDumpDispatch } from '@/composables/useDumpDispatch';
            export { useScreenStore } from '@/store/screen';
            export { useSplitPanesStore } from '@/store/split-panes';
            export { useLogStore } from '@/store/logs';
            export { usePayloadStore } from '@ui/stores/payload';
            export { useGlobalSearchStore } from '@ui/stores/global-search';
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
        send: (channel: string, data: any) => sent.push({ channel, data }),
        on() {},
        off() {},
        invoke: async () => null
    }
});

const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const tab = (screen_name: string) => ({ screen_name, raise_in: 0, visible: true, pinned: false, new_window: false });
const dump = (id: string, screen: string) => ({
    id,
    type: 'dump',
    dump: { dump: id },
    to_screen: tab(screen),
    application_path: ''
});

const setup = () => {
    app.setActivePinia(app.createPinia());
    sent.length = 0;
    const nav = app.useScreenNavigation();
    const screens = app.useScreenStore();
    const payloads = app.usePayloadStore();
    for (const name of ['home', 'orders', 'users']) nav.addScreen(tab(name));
    payloads.payload = [dump('h1', 'home'), dump('o1', 'orders'), dump('u1', 'users')];
    nav.toggleScreen('home');
    const ids = () => payloads.dumpsBagFiltered.map((item: any) => item.id);
    return { nav, screens, payloads, ids };
};

test('making a tab active always shows the dumps of that tab', () => {
    const { screens, ids } = setup();

    screens.activeScreen('orders');

    assert.deepEqual(ids(), ['o1']);
});

test('a detached tab is hidden, its window closing brings it back and the open tab stays', () => {
    const { nav, screens, ids } = setup();
    nav.toggleScreen('orders');

    nav.openScreenWindow('orders');
    assert.equal(screens.get('orders').visible, false);
    assert.equal(screens.screen, 'users');
    assert.deepEqual(ids(), ['u1']);

    nav.handleScreenWindowClosed({}, { screen: 'orders', project: '' });
    nav.handleScreenWindowClosed({}, { screen: 'orders', project: '' });
    assert.equal(screens.get('orders').visible, true);
    assert.equal(screens.screen, 'users');
    assert.deepEqual(ids(), ['u1']);
});

test('the next tab is never a hidden one', () => {
    const { screens } = setup();
    screens.hidden('orders');

    assert.equal(screens.getNext('home').screen_name, 'users');
    screens.hidden('users');
    assert.equal(screens.getNext('home'), null);
});

test('with a split open, a dump for the other pane leaves the left list alone', async () => {
    const { nav, payloads, ids } = setup();
    app.useSplitPanesStore().setSplit('orders', 'vertical');
    app.useDumpDispatch(nav).DUMP_HANDLERS.dump(null, { content: dump('o2', 'orders') });
    await new Promise((done) => setTimeout(done, 150));

    assert.deepEqual(ids(), ['h1']);
    assert.deepEqual(
        payloads.matching(payloads.get('orders')).map((item: any) => item.id),
        ['o1', 'o2']
    );

    app.useGlobalSearchStore().search = 'o2';
    assert.deepEqual(
        payloads.matching(payloads.get('orders')).map((item: any) => item.id),
        ['o2']
    );
});

test('a detached Logs window gets every log, past the first page too', () => {
    const { nav } = setup();
    const logs = app.useLogStore();
    for (let i = 0; i < 30; i++) {
        logs.add({ log_application: { level: 'info', message: `log ${i}`, context: [null, String(i)] } });
    }

    nav.openScreenWindow('logs');

    const show = sent.find(({ channel }) => channel === 'screen-window:show');
    assert.equal(Object.keys(show!.data.logs).length, 30);
});
