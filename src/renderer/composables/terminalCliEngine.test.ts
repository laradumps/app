import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TerminalCliEngine, type TerminalContext } from './terminalCliEngine.ts';

function createMockContext(overrides?: Partial<TerminalContext>): { ctx: TerminalContext; calls: string[] } {
    const calls: string[] = [];
    const ctx: TerminalContext = {
        activeScreens: ['home', 'logs', 'orders', 'profiler'],
        installedThemes: [
            { name: 'Terminal', id: '01terminal', premium: true, colors: { '--color-primary': '#4ec962' } },
            { name: 'Ember', id: '01ember', premium: false, colors: { '--color-primary': '#f2783c' } },
            { name: 'Sakura', id: '01sakura', premium: true, colors: { '--color-primary': '#d4588a' } }
        ],
        projects: [{ project: 'My Shop', path: '/var/www/shop' }],
        currentScreen: 'home',
        currentTheme: 'Terminal',
        currentProject: 'My Shop',
        isPaused: false,
        isXdebugConnected: false,
        mcpEnabled: true,
        mcpPort: 3002,
        actions: {
            clearAll: () => calls.push('clearAll'),
            togglePause: () => calls.push('togglePause'),
            switchScreen: (name) => calls.push(`switchScreen:${name}`),
            switchTheme: (name) => {
                calls.push(`switchTheme:${name}`);
                return name === 'Terminal' || name === 'dark' || name === 'Ember';
            },
            switchProject: (name) => {
                calls.push(`switchProject:${name}`);
                return name === 'My Shop';
            },
            toggleAlwaysOnTop: () => calls.push('toggleAlwaysOnTop'),
            toggleXdebug: (action) => calls.push(`toggleXdebug:${action}`),
            openSSH: () => calls.push('openSSH'),
            openSettings: () => calls.push('openSettings'),
            setFilter: (text) => calls.push(`setFilter:${text}`),
            setZoom: (factor) => calls.push(`setZoom:${factor}`),
            openDocs: () => calls.push('openDocs'),
            notify: (msg, type) => calls.push(`notify:${type}:${msg}`)
        },
        ...overrides
    };
    return { ctx, calls };
}

test('terminal CLI engine: returns empty suggestions for non-command query', () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    assert.deepEqual(engine.getSuggestionsFor('search term', ctx), []);
    assert.deepEqual(engine.getSuggestionsFor('OrderController', ctx), []);
    assert.deepEqual(engine.getSuggestionsFor('', ctx), []);
    assert.equal(engine.isCommandInput('OrderController'), false);
});

test('terminal CLI engine: supports bare command autocomplete and Tab argument completion', () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    const themePrefix = engine.getSuggestionsFor('the', ctx);
    assert.equal(themePrefix.length, 1);
    assert.equal(themePrefix[0].value, 'theme');
    assert.equal(themePrefix[0].hasArgs, true);

    const themeArgs = engine.getSuggestionsFor('theme ', ctx);
    assert.ok(themeArgs.some((s) => s.value === 'theme Terminal' && s.swatch === '#4ec962'));
    assert.ok(themeArgs.some((s) => s.value === 'theme Ember'));
    assert.ok(themeArgs.some((s) => s.value === 'theme dark'));

    const allOnTab = engine.getSuggestionsFor('', ctx, { allowEmpty: true });
    assert.ok(allOnTab.length >= 12);
    assert.ok(allOnTab.some((s) => s.value === 'theme'));
});

test('terminal CLI engine: returns command suggestions when typing /', () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    const all = engine.getSuggestionsFor('/', ctx);
    assert.ok(all.length >= 12);
    assert.ok(all.some((s) => s.value === '/clear'));
    assert.ok(all.some((s) => s.value === '/screen'));
    assert.ok(all.some((s) => s.value === '/theme'));

    const filtered = engine.getSuggestionsFor('/sc', ctx);
    assert.ok(filtered.some((s) => s.value === '/screen'));
    assert.ok(!filtered.some((s) => s.value === '/clear'));
});

test('terminal CLI engine: returns argument suggestions for /screen', () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    const suggestions = engine.getSuggestionsFor('/screen ', ctx);
    assert.ok(suggestions.length > 0);
    assert.ok(suggestions.some((s) => s.value === '/screen logs'));
    assert.ok(suggestions.some((s) => s.value === '/screen next'));

    const filtered = engine.getSuggestionsFor('/screen or', ctx);
    assert.ok(filtered.some((s) => s.value === '/screen orders'));
    assert.ok(!filtered.some((s) => s.value === '/screen logs'));
});

test('terminal CLI engine: returns argument suggestions for /theme', () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    const suggestions = engine.getSuggestionsFor('/theme ', ctx);
    assert.ok(suggestions.some((s) => s.value === '/theme Terminal'));
    assert.ok(suggestions.some((s) => s.value === '/theme Ember'));
    assert.ok(suggestions.some((s) => s.value === '/theme dark'));
});

test('terminal CLI engine: executes both bare and slash commands', async () => {
    const engine = new TerminalCliEngine();
    const { ctx, calls } = createMockContext();

    assert.equal(await engine.runCommand('clear', ctx), true);
    assert.ok(calls.includes('clearAll'));

    assert.equal(await engine.runCommand('theme Ember', ctx), true);
    assert.ok(calls.includes('switchTheme:Ember'));

    assert.equal(await engine.runCommand('/pause', ctx), true);
    assert.ok(calls.includes('togglePause'));
    assert.ok(calls.includes('notify:info:Terminal: Paused incoming payloads'));

    assert.equal(await engine.runCommand('/screen logs', ctx), true);
    assert.ok(calls.includes('switchScreen:logs'));

    assert.equal(await engine.runCommand('/unknown_cmd', ctx), false);
    assert.equal(await engine.runCommand('free search term', ctx), false);
});

test('terminal CLI engine: zoom starts from the zoom of the window', async () => {
    const engine = new TerminalCliEngine();
    const { ctx, calls } = createMockContext({ zoom: 1.5 });

    await engine.runCommand('/zoom in', ctx);
    await engine.runCommand('/zoom out', ctx);
    await engine.runCommand('/zoom reset', ctx);

    assert.ok(calls.includes('setZoom:1.6'));
    assert.ok(calls.includes('setZoom:1.4'));
    assert.ok(calls.includes('setZoom:1'));
});

test('terminal CLI engine: without a place to print, status and unknown commands answer in a toast', async () => {
    const engine = new TerminalCliEngine();
    const { ctx, calls } = createMockContext();

    await engine.runCommand('/status', ctx);
    await engine.runCommand('/nope', ctx);

    assert.ok(calls.some((call) => call.startsWith('notify:info:project My Shop · screen #home (live)')));
    assert.ok(calls.some((call) => call.startsWith('notify:error:Terminal: Command not found "/nope"')));
});

test('terminal CLI engine: manages history correctly', async () => {
    const engine = new TerminalCliEngine();
    const { ctx } = createMockContext();

    await engine.runCommand('clear', ctx);
    await engine.runCommand('screen logs', ctx);

    assert.equal(engine.navigateHistory('up'), 'screen logs');
    assert.equal(engine.navigateHistory('up'), 'clear');
    assert.equal(engine.navigateHistory('down'), 'screen logs');
    assert.equal(engine.navigateHistory('down'), '');
});
