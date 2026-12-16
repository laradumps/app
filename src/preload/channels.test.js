import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INVOKE, RECEIVE, RECEIVE_PREFIXES, SEND, SEND_PREFIXES } from './channels.js';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');

const KNOWN_UNHANDLED_SEND = new Set(['storage.set-active']);
const KNOWN_INTERNAL_MAIN_ON = new Set(['dump', 'dump_group']);
const KNOWN_UNUSED_SEND = new Set(['storage.get-app-url']);
const KNOWN_UNUSED_INVOKE = new Set([
    'cloud.devices.list',
    'cloud.devices.revoke',
    'cloud.remote.captureLink',
    'cloud.remote.captureStop',
    'cloud.remote.setBaseUrl'
]);
const KNOWN_UNUSED_RECEIVE = new Set(['storage.get-app-url.reply']);
const TEMPLATE_WINDOW_PREFIXES = ['main', 'screen-window'];

function walkSourceFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walkSourceFiles(fullPath));
        } else if (/\.(ts|js|mjs|vue)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
            out.push(fullPath);
        }
    }
    return out;
}

function readAllSources(subdirs) {
    return subdirs.flatMap((sub) => walkSourceFiles(path.join(SRC_ROOT, sub))).map((filePath) => ({
        filePath,
        content: fs.readFileSync(filePath, 'utf8')
    }));
}

function extractStorageChannelConstants() {
    const storagePath = path.join(SRC_ROOT, 'main', 'storage.ts');
    const storageSource = fs.readFileSync(storagePath, 'utf8');
    const map = {};
    for (const match of storageSource.matchAll(/(\w+)\s*:\s*['"]([^'"]+)['"]/g)) {
        map[match[1]] = match[2];
    }
    return map;
}

function collectMainHandlers() {
    const constants = extractStorageChannelConstants();
    const mainFiles = readAllSources(['main']);
    const onChannels = new Set();
    const handleChannels = new Set();

    for (const { filePath, content } of mainFiles) {
        for (const match of content.matchAll(/ipcMain\.(?:on|once)\(\s*['"]([^'"]+)['"]/g)) {
            onChannels.add(match[1]);
        }
        for (const match of content.matchAll(/ipcMain\.(?:on|once)\(\s*CHANNELS\.(\w+)/g)) {
            if (constants[match[1]]) onChannels.add(constants[match[1]]);
        }
        for (const match of content.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
            handleChannels.add(match[1]);
        }
        for (const match of content.matchAll(/ipcMain\.handle\(\s*CHANNELS\.(\w+)/g)) {
            if (constants[match[1]]) handleChannels.add(constants[match[1]]);
        }
        if (filePath.endsWith(path.join('main', 'cloud', 'ipc.ts'))) {
            for (const match of content.matchAll(/\bhandle\(\s*['"]([^'"]+)['"]/g)) {
                handleChannels.add(match[1]);
            }
        }
    }

    return { onChannels, handleChannels };
}

function collectClientUsedChannels() {
    const clientText = readAllSources(['renderer', 'ui', 'lens'])
        .map((entry) => entry.content)
        .join('\n');

    const dynamicTemplates = new Set();
    for (const match of clientText.matchAll(/`\$\{windowName\}(:[a-z0-9:.-]+)`/g)) {
        for (const prefix of TEMPLATE_WINDOW_PREFIXES) {
            dynamicTemplates.add(`${prefix}${match[1]}`);
        }
    }

    return (channel) => clientText.includes(channel) || dynamicTemplates.has(channel);
}

test('preload channels lists contain no duplicate channel names', () => {
    for (const [name, list] of [
        ['SEND', SEND],
        ['INVOKE', INVOKE],
        ['RECEIVE', RECEIVE]
    ]) {
        const seen = new Set();
        const duplicates = [];
        for (const channel of list) {
            if (seen.has(channel)) duplicates.push(channel);
            seen.add(channel);
        }
        assert.deepEqual(duplicates, [], `${name} has duplicate entries`);
    }
});

test('every SEND and INVOKE channel has a registered handler in main', () => {
    const { onChannels, handleChannels } = collectMainHandlers();

    const missingSend = SEND.filter((channel) => !onChannels.has(channel) && !KNOWN_UNHANDLED_SEND.has(channel));
    const missingInvoke = INVOKE.filter((channel) => !handleChannels.has(channel));

    assert.deepEqual(missingSend, []);
    assert.deepEqual(missingInvoke, []);
});

test('every main IPC handler is allowlisted in preload channels', () => {
    const { onChannels, handleChannels } = collectMainHandlers();
    const sendSet = new Set(SEND);
    const invokeSet = new Set(INVOKE);

    const unlistedOn = [...onChannels].filter(
        (channel) =>
            !sendSet.has(channel) &&
            !SEND_PREFIXES.some((prefix) => channel.startsWith(prefix)) &&
            !KNOWN_INTERNAL_MAIN_ON.has(channel)
    );
    const unlistedHandle = [...handleChannels].filter((channel) => !invokeSet.has(channel));

    assert.deepEqual(unlistedOn, []);
    assert.deepEqual(unlistedHandle, []);
});

test('every preload channel is referenced by renderer, ui, or lens (excluding documented doubtful channels)', () => {
    const isUsedInClient = collectClientUsedChannels();

    const unusedSend = SEND.filter((channel) => !isUsedInClient(channel) && !KNOWN_UNUSED_SEND.has(channel));
    const unusedInvoke = INVOKE.filter((channel) => !isUsedInClient(channel) && !KNOWN_UNUSED_INVOKE.has(channel));
    const unusedReceive = RECEIVE.filter(
        (channel) =>
            !isUsedInClient(channel) &&
            !RECEIVE_PREFIXES.some((prefix) => channel.startsWith(prefix)) &&
            !KNOWN_UNUSED_RECEIVE.has(channel)
    );

    assert.deepEqual(unusedSend, []);
    assert.deepEqual(unusedInvoke, []);
    assert.deepEqual(unusedReceive, []);
});
