import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');

const bundle = await build({
    stdin: {
        contents: `
            export { nextTick } from 'vue';
            export { createPinia, setActivePinia } from 'pinia';
            export { useDumpDispatch } from '@/composables/useDumpDispatch';
            export { useScreenNavigation } from '@/composables/useScreenNavigation';
            export { useMcpBridge } from '@/composables/useMcpBridge';
            export { useProjectShelf } from '@/composables/useProjectShelf';
            export { useProjectShelfStore } from '@/store/project-shelf';
            export { usePausePayloadStore } from '@/store/pauses';
            export { useProfileStore } from '@/store/profile';
            export { useScreenStore } from '@/store/screen';
            export { useLogStore } from '@/store/logs';
            export { usePauseLogsStore } from '@/store/pauses';
            export { useColorStore } from '@ui/stores/colors';
            export { usePayloadStore } from '@ui/stores/payload';
            export { useSettingsStore } from '@ui/stores/settings';
            export { useCurrentProject } from '@ui/stores/current-project';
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
const listeners = new Map<string, (event: unknown, message: any) => unknown>();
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
        send: (channel: string, data: any) => sent.push({ channel, data }),
        on: (channel: string, listener: any) => listeners.set(channel, listener),
        off() {},
        invoke: async () => null
    }
});

const app = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

let nav: any;
let handlers: Record<string, (event: unknown, message: { content: any }) => void>;

const A = '/w/a';
const B = '/w/b';
const send = (path: string, id: string, extra: Record<string, unknown> = {}, channel = 'dump') =>
    handlers[channel](null, {
        content: {
            id,
            type: 'dump',
            application_path: `${path}/`,
            date_time: new Date(),
            to_screen: { screen_name: 'home', raise_in: 0, new_window: false },
            ...extra
        }
    });
const log = (path: string, id: string, extra: Record<string, unknown> = {}) =>
    send(
        path,
        id,
        { log_application: { level: 'info', message: id, context: ['', id] }, to_screen: undefined, ...extra },
        'log_application'
    );
const open = async (path: string) => {
    app.useCurrentProject().set({ project: path.slice(3), path });
    await app.nextTick();
};
const shown = () => app.usePayloadStore().payload.map((dump: any) => dump.id);
const checks = () => sent.filter(({ channel }) => channel === 'storage.check').map(({ data }) => data);

beforeEach(() => {
    storage.clear();
    app.setActivePinia(app.createPinia());
    app.useCurrentProject().set({ project: 'a', path: A });
    app.useScreenStore().add({ screen_name: 'home', raise_in: 0, visible: true, pinned: false, new_window: false });
    nav = app.useScreenNavigation();
    handlers = app.useDumpDispatch(nav).DUMP_HANDLERS;
    sent.length = 0;
});

test('dumps of another project wait, and both histories survive switching back and forth', async () => {
    send(A, 'a1');
    send(B, 'b1');
    send(A, 'a2');
    log(A, 'la');
    log(B, 'lb');

    assert.deepEqual(shown(), ['a1', 'a2']);
    assert.equal(app.useCurrentProject().projectInfo.path, A);
    assert.equal(app.useProjectShelfStore().unseen[B], 2);

    await open(B);
    assert.deepEqual(shown(), ['b1']);
    assert.deepEqual(Object.keys(app.useLogStore().logs), ['log_lb']);

    send(A, 'a3');
    send(B, 'b2');
    await open(A);
    assert.deepEqual(shown(), ['a1', 'a2', 'a3']);
    assert.deepEqual(Object.keys(app.useLogStore().logs), ['log_la']);

    await open(B);
    assert.deepEqual(shown(), ['b1', 'b2']);
});

test('contains reads a JSON value sent as text or as an object', async () => {
    const contains = { validate: { content: 'paid', is_case_sensitive: false, is_whole_word: false } };
    send(A, 'text', { type: 'json', json: { string: '{"status":"paid"}' } }, 'json');
    send(A, 'object', { type: 'json', json: { string: { status: 'paid' } } }, 'json');
    send(A, 'other', { type: 'json', json: { string: { status: 'open' } } }, 'json');
    for (const id of ['text', 'object', 'other']) send(A, id, contains, 'validate');

    assert.deepEqual(
        app.usePayloadStore().payload.map((dump: any) => dump.str_contains.success),
        [true, true, false]
    );
});

test('contains reads a dumped string as it was sent, with its quotes and line breaks', async () => {
    const cases: [unknown, string, boolean][] = [
        ['{"id":1}', '"id":1', true],
        ['first\nsecond', 'first\nsecond', true],
        ['hello', '"hello"', false],
        [{ ld: { t: 's', v: '{"id":1,"name":"', cut: 9 } }, '"id":1', true],
        [{ ld: { t: 'a', n: 1, k: [['status', 'paid']] } }, 'paid', true]
    ];
    cases.forEach(([dump, content], i) => {
        send(A, `c${i}`, { dump: { dump, variable_type: 'string' } });
        send(A, `c${i}`, { validate: { content, is_case_sensitive: false, is_whole_word: false } }, 'validate');
    });

    assert.deepEqual(
        app.usePayloadStore().payload.map((dump: any) => dump.str_contains.success),
        cases.map(([, , found]) => found)
    );
});

test('edits of a waiting dump apply when its project opens', async () => {
    send(A, 'a1');
    send(B, 'b1');
    send(B, 'b1', { color: { color: 'red' } }, 'color');
    send(B, 'b1', { to_screen: { screen_name: 'orders', raise_in: 0 } }, 'screen');

    assert.equal(app.useProjectShelfStore().unseen[B], 1);
    await open(B);
    const [dump] = app.usePayloadStore().payload;
    assert.equal(dump.color, 'red');
    assert.equal(dump.to_screen.screen_name, 'orders');
});

test('each project keeps its tabs, active tab and search', async () => {
    send(A, 'a1', { to_screen: { screen_name: 'payments', raise_in: 0, new_window: false } });
    app.useScreenStore().activeScreen('payments');
    app.useGlobalSearchStore().search = 'total';

    await open(B);
    assert.deepEqual(
        app.useScreenStore().screens.map((screen: any) => screen.screen_name),
        ['home']
    );
    assert.equal(app.useGlobalSearchStore().search, '');

    await open(A);
    assert.equal(app.useScreenStore().screen, 'payments');
    assert.equal(app.useGlobalSearchStore().search, 'total');
    assert.equal(app.usePayloadStore().filteredPayload.length, 1);
});

test('ds()->clear() empties only the project that called it', async () => {
    send(A, 'a1');
    send(B, 'b1');
    send(B, 'c', {}, 'clear');
    send(B, 'b2');

    assert.deepEqual(shown(), ['a1']);
    await open(B);
    assert.deepEqual(shown(), ['b2']);

    await send(A, 'c', {}, 'clear');
    await open(A);
    assert.deepEqual(shown(), []);
});

test('pause drops what arrives and survives a switch without losing what was waiting', async () => {
    send(A, 'a1');
    send(B, 'b1');
    app.usePausePayloadStore().setPause(true);
    send(B, 'b2');

    await open(B);
    assert.deepEqual(shown(), ['b1']);
    assert.equal(app.usePausePayloadStore().is_paused, true);
});

test('only the first sender moves an idle app; later ones register without taking over', () => {
    send(B, 'b1');
    assert.deepEqual(checks(), [{ applicationPath: `${B}/`, received: false }]);

    send('/w/c', 'c1');
    send('/w/c', 'c2');
    assert.deepEqual(checks().slice(1), [{ applicationPath: '/w/c/', received: true }]);
});

test('with no project selected, the first sender owns the list', () => {
    app.setActivePinia(app.createPinia());
    app.useCurrentProject().remove();
    handlers = app.useDumpDispatch(app.useScreenNavigation()).DUMP_HANDLERS;

    send(A, 'a1');
    send(B, 'b1');
    assert.deepEqual(shown(), ['a1']);
});

test('remote dumps stay on screen whatever their path', () => {
    send(A, 'a1');
    send('/srv/app', 'r1', { origin: { kind: 'remote' } });
    assert.deepEqual(shown(), ['a1', 'r1']);
});

test('the dump limit holds per screen for waiting projects', async () => {
    app.useSettingsStore().settings.limit_dumps = 3;
    send(A, 'a1');
    for (let i = 1; i <= 6; i++) send(B, `b${i}`);
    send(B, 'o1', { to_screen: { screen_name: 'orders', raise_in: 0, new_window: false } });

    await open(B);
    assert.deepEqual(shown(), ['b4', 'b5', 'b6', 'o1']);
});

test('under memory pressure projects off screen are trimmed first', async () => {
    for (let i = 1; i <= 5; i++) send(A, `a${i}`);
    await open(B);
    for (let i = 1; i <= 5; i++) send(A, `x${i}`);
    send(B, 'b1');

    const shelf = app.useProjectShelfStore();
    assert.equal(shelf.trim(2), true);
    assert.equal(shelf.trim(2), false);
    assert.deepEqual(shown(), ['b1']);
    await open(A);
    assert.deepEqual(shown(), ['a4', 'a5', 'x4', 'x5']);
});

test('removing a project forgets its data', async () => {
    send(A, 'a1');
    send(B, 'b1');
    const { forget } = app.useProjectShelf();

    forget(B);
    await open(B);
    assert.deepEqual(shown(), []);

    forget(B);
    await open(A);
    assert.deepEqual(shown(), ['a1']);
    assert.equal(app.useProjectShelfStore().shelves.size, 0);
});

test('a waiting dump tells which project holds it', () => {
    send(A, 'a1');
    send(B, 'b1');
    assert.equal(app.useProjectShelfStore().holderOf('b1'), B);
    assert.equal(app.useProjectShelfStore().holderOf('a1'), undefined);
});

test('the rail lists senders in order, keeps the project on screen and forgets removed ones', async () => {
    const shelf = app.useProjectShelfStore();
    assert.deepEqual(shelf.rail, [A]);

    send(A, 'a1');
    send(B, 'b1');
    send(A, 'a2');
    assert.deepEqual(shelf.rail, [A, B]);

    await open('/w/c');
    assert.deepEqual(shelf.rail, [A, B, '/w/c']);

    app.useProjectShelf().forget(B);
    assert.deepEqual(shelf.rail, [A, '/w/c']);
});

test('a project opened by hand stays on the rail, in the same place, before it sends anything', async () => {
    const shelf = app.useProjectShelfStore();
    await open(B);
    assert.deepEqual(shelf.rail, [A, B]);
    await open(A);
    assert.deepEqual(shelf.rail, [A, B]);

    send('/w/c', 'c1');
    send(B, 'b1');
    assert.deepEqual(shelf.rail, [A, B, '/w/c']);

    app.useProjectShelf().forget(B);
    assert.deepEqual(shelf.rail, [A, '/w/c']);
});

const toShared = { to_screen: { screen_name: 'shared', raise_in: 0, new_window: false } };
const windowUpdates = () =>
    sent.filter(({ channel }) => channel === 'send-screen-window-update').map(({ data }) => data);
const visible = (name: string) => app.useScreenStore().get(name)?.visible;

test('a detached window keeps to its project and stays live while another is on screen', async () => {
    send(A, 'a1', toShared);
    nav.openScreenWindow('shared');
    assert.equal(sent.find(({ channel }) => channel === 'screen-window:show')!.data.project, A);

    await open(B);
    send(B, 'b1', toShared);
    assert.equal(visible('shared'), true);
    assert.deepEqual(windowUpdates(), []);

    send(A, 'a2', toShared);
    const [update, ...rest] = windowUpdates();
    assert.equal(rest.length, 0);
    assert.equal(update.project, A);
    assert.deepEqual(
        update.append.map((dump: any) => dump.id),
        ['a2']
    );

    sent.length = 0;
    await open(A);
    assert.equal(visible('shared'), false);
    assert.deepEqual(windowUpdates(), []);
    assert.deepEqual(shown(), ['a1', 'a2']);
});

test('closing a window brings its tab back only in its own project', async () => {
    send(A, 'a1', toShared);
    nav.openScreenWindow('shared');
    await open(B);
    send(B, 'b1', toShared);
    nav.openScreenWindow('shared');

    nav.handleScreenWindowClosed({}, { screen: 'shared', project: A });
    assert.equal(visible('shared'), false);
    await open(A);
    assert.equal(visible('shared'), true);
    await open(B);
    assert.equal(visible('shared'), false);
});

test('a project off screen can open, fill and lose dumps in its own window', async () => {
    send(A, 'a1');
    send(B, 'b1', { to_screen: { screen_name: 'shared', raise_in: 0, new_window: true } });
    const show = sent.find(({ channel }) => channel === 'screen-window:show')!.data;
    assert.equal(show.project, B);
    assert.deepEqual(
        show.payload.map((dump: any) => dump.id),
        ['b1']
    );
    send(B, 'b2', toShared);

    nav.handleScreenDumpsRemove({}, { id: 'b1' });
    assert.deepEqual(
        windowUpdates()
            .at(-1)
            .payload.map((dump: any) => dump.id),
        ['b2']
    );

    await open(B);
    assert.deepEqual(shown(), ['b2']);
    assert.equal(visible('shared'), false);
});

test('a clear empties only the windows of its project', () => {
    send(A, 'a1', toShared);
    nav.openScreenWindow('shared');
    send(B, 'c', {}, 'clear');
    assert.deepEqual(windowUpdates(), []);

    send(A, 'c', {}, 'clear');
    assert.deepEqual(windowUpdates(), [{ screen: 'shared', project: A, payload: [], logs: {} }]);
});

test('a detached Logs window of a project off screen gets its new logs once each', async () => {
    log(A, 'l1');
    app.useScreenStore().add({ screen_name: 'logs', raise_in: 0, visible: true, pinned: false, new_window: false });
    nav.openScreenWindow('logs');
    await open(B);

    const entry = (id: string, fp: string) =>
        send(
            A,
            id,
            {
                fp,
                log_application: { level: 'info', message: id, context: ['', id] },
                to_screen: { screen_name: 'logs' }
            },
            'log_application'
        );
    entry('l2', 'same');
    entry('l3', 'same');
    assert.deepEqual(Object.keys(windowUpdates().at(-1).logs), ['log_l1', 'log_l2']);
});

test('a watcher turned off in the project file closes only a tab with nothing in it', async () => {
    const turnedOff = (value: string) => nav.handleAddScreen({ detail: { value, selected: false } });
    app.useScreenStore().add({ screen_name: 'mail', raise_in: 0, visible: true, pinned: false, new_window: false });
    send(B, 'b1', { to_screen: { screen_name: 'queries', raise_in: 0, new_window: false } });
    await open(B);

    turnedOff('queries');
    turnedOff('mail');
    assert.equal(visible('queries'), true);
    assert.equal(visible('mail'), undefined);
});

const ask = async (kind: string, params: Record<string, unknown> = {}) => {
    await listeners.get('mcp.query')!({}, { id: 'q', kind, params });
    return sent.findLast(({ channel }) => channel === 'mcp.query.reply:q')!.data;
};
const idsOf = ({ data }: any) => Object.values(data).map((item: any) => item.id ?? item.log_id);

test('MCP reads the project on screen by default and another connected one by name', async () => {
    app.useSettingsStore().settings.mcp_enabled = true;
    app.useMcpBridge();
    send(A, 'a1');
    send(B, 'b1');
    send(B, 'b1', { with_label: { label: 'paid' } }, 'label');
    log(B, 'l1');
    send(B, 'p1', { profiler: { label: 'GET /b', total_duration_ms: 9 } }, 'profiler');

    assert.deepEqual(idsOf(await ask('dumps')), ['a1']);
    const held = await ask('dumps', { project: 'b' });
    assert.deepEqual(idsOf(held), ['b1']);
    assert.equal(held.data[0].with_label.label, 'paid');
    assert.deepEqual(idsOf(await ask('logs', { project: B })), ['log_l1']);
    assert.equal((await ask('profiler', { project: 'B' })).data[0].label, 'GET /b');

    const info = (await ask('project-info')).data;
    assert.equal(info.path, A);
    assert.deepEqual(
        info.connected_projects.map(({ path, on_screen }: any) => [path, on_screen]),
        [
            [A, true],
            [B, false]
        ]
    );
    assert.deepEqual(shown(), ['a1']);
});

test('MCP reads a repeated log at its last time, so the newest log comes last', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1000 });
    app.useSettingsStore().settings.mcp_enabled = true;
    app.useMcpBridge();

    for (const project of [A, B]) {
        for (const [id, fp] of [
            ['l1', 'repeated'],
            ['l2', 'other'],
            ['l3', 'repeated']
        ]) {
            t.mock.timers.tick(1000);
            log(project, id, { fp });
        }

        const logs = await ask('logs', { project });
        assert.deepEqual(idsOf(logs), ['log_l2', 'log_l1']);
        assert.equal(logs.data[1].repeat.count, 2);
        assert.equal(logs.data[1].created_at, new Date().toISOString());
    }
});

test('MCP clear_dumps empties only the dumps of the project on screen, its windows included', async () => {
    app.useSettingsStore().settings.mcp_enabled = true;
    app.useMcpBridge();
    send(A, 'a1');
    send(A, 'a2', toShared);
    log(A, 'la');
    send(A, 'p1', { profiler: { label: 'GET /a', total_duration_ms: 9 } }, 'profiler');
    send(B, 'b1');
    log(B, 'lb');
    nav.openScreenWindow('shared');
    nav.openScreenWindow('logs');
    app.useGlobalSearchStore().search = 'a';
    app.useColorStore().add('red');
    app.usePauseLogsStore().setPause(true);
    sent.length = 0;

    assert.deepEqual(await ask('action:clear-dumps'), { data: { status: 'success' } });

    assert.deepEqual(windowUpdates(), [{ screen: 'shared', project: A, payload: [] }]);
    assert.equal(sent.filter(({ channel }) => channel === 'storage.get').length, 0);
    assert.deepEqual(shown(), []);
    assert.deepEqual(app.useColorStore().colors, []);
    assert.deepEqual(idsOf(await ask('logs')), ['log_la']);
    assert.equal((await ask('profiler')).data[0].label, 'GET /a');
    assert.equal(app.useGlobalSearchStore().search, 'a');
    assert.equal(app.usePauseLogsStore().is_paused, true);
    assert.deepEqual(idsOf(await ask('dumps', { project: B })), ['b1']);
    assert.deepEqual(idsOf(await ask('logs', { project: B })), ['log_lb']);
});

test('MCP never answers for a project that is unknown or ambiguous', async () => {
    app.useSettingsStore().settings.mcp_enabled = true;
    app.useMcpBridge();
    send(A, 'a1');
    send('/x/b', 'x1');
    send(B, 'b1');

    for (const project of ['nope', '/etc', 'b']) {
        const reply = await ask('dumps', { project });
        assert.equal(reply.data, undefined);
        assert.match(reply.not_found, /Connected: \/w\/a, \/x\/b, \/w\/b/);
    }
    assert.deepEqual(idsOf(await ask('dumps', { project: B })), ['b1']);
});

test('a page reload brings back every project, its tabs and what was on screen', async () => {
    let kept: string | null = null;
    globals.window.__ldIpc = {
        sendSync: (channel: string, session: string) => (channel === 'session.keep' ? (kept = session) : kept)
    };

    send(A, 'a1', { fp: 'same' });
    send(A, 'a2', { to_screen: { screen_name: 'payments', raise_in: 0, new_window: false } });
    log(A, 'la');
    send(B, 'b1');
    send(B, 'b1', { color: { color: 'red' } }, 'color');
    await open(B);
    send(A, 'a3');
    log(A, 'lb');
    await open('/w/c');
    await open(A);
    send(B, 'b2');
    app.useScreenStore().activeScreen('payments');
    app.useScreenStore().markDetached('logs', B);
    app.useGlobalSearchStore().search = 'a';
    app.usePausePayloadStore().setPause(true);

    const state = () => {
        const { shown, senders, unseen, rail } = app.useProjectShelfStore();
        const { screens, screen, detached } = app.useScreenStore();
        return structuredClone(
            JSON.parse(
                JSON.stringify({
                    ...{ shown, senders, unseen, rail, screens, screen, detached },
                    dumps: app.usePayloadStore().payload,
                    onScreen: app.usePayloadStore().filteredPayload,
                    logs: app.useLogStore().logs,
                    held: app.useProjectShelfStore().dumpsOn(B),
                    search: app.useGlobalSearchStore().search,
                    paused: app.usePausePayloadStore().is_paused
                })
            )
        );
    };
    const before = state();
    app.useProjectShelf().keepSession();

    app.setActivePinia(app.createPinia());
    nav = app.useScreenNavigation();
    handlers = app.useDumpDispatch(nav).DUMP_HANDLERS;
    app.useProjectShelf().restoreSession();
    delete globals.window.__ldIpc;

    assert.deepEqual(state(), before);
    assert.ok(app.usePayloadStore().payload[0].date_time instanceof Date);

    app.usePausePayloadStore().setPause(false);
    send(A, 'a4', { fp: 'same' });
    assert.equal(app.usePayloadStore().payload.length, before.dumps.length);
    await open(B);
    assert.deepEqual(shown(), ['b1', 'b2']);
    assert.equal(app.usePayloadStore().payload[0].color, 'red');
});
