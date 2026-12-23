import { DEFAULT_SETTINGS } from '../shared/settings/defaults';
import { Settings, Shortcut } from '../shared/settings/types';
import { applyShortcutUpdate, buildShortcutList, ShortcutUpdatePayload } from './shortcuts';
import { app, ipcMain } from 'electron';
import { DEFAULT_SERVER_TOKEN } from './server-auth';
import { removeWindowShortcut, setWindowShortcut } from './window-shortcuts';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const homeDir = os.homedir();

/**
 * Resolves the absolute path to the application's configuration directory
 * based on the XDG Base Directory Specification and OS-native standards.
 *
 * * Logic priority:
 *
 * 1. $XDG_CONFIG_HOME/laradumps (if environment variable is set)
 * 2. $HOME/.config/laradumps (Linux/macOS fallback)
 * 3. %APPDATA%\laradumps (Windows standard)
 */
function getConfigDir() {
    const operatingSystem = os.platform();

    if (operatingSystem === 'linux' || operatingSystem === 'darwin') {
        let laradumpsConfigDir = process.env.XDG_CONFIG_HOME;

        // if XDG_CONFIG_HOME does not exist, default to $HOME/.config/laradumps
        if (laradumpsConfigDir === undefined) {
            return path.join(homeDir, '.config', 'laradumps');
        }

        return path.join(laradumpsConfigDir, 'laradumps');
    }

    const winConfig = process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');

    return path.join(winConfig, 'laradumps');
}

const settingsDir = getConfigDir();
if (app.isPackaged && !fs.existsSync(settingsDir)) {
    fs.mkdirSync(settingsDir, { recursive: true });
}
const settingsPath = app.isPackaged ? path.join(settingsDir, 'settings.json') : path.join(__dirname, 'settings.json');

const defaultSettings = DEFAULT_SETTINGS;

export const init = async () => {
    ipcMain.on('settings.store', async (_event: any, data: Settings) => {
        const { window_x, window_y, window_width, window_height } = getSettings() as Record<string, any>;
        await setSettings({ ...data, window_x, window_y, window_width, window_height } as Settings);
    });
    ipcMain.on('settings.init-shortcuts', initShortcuts);
    ipcMain.on('settings.clear-shortcuts', clearShortcuts);
    ipcMain.on('local-shortcut:get', (event) => {
        event.reply('app:local-shortcut::list', buildShortcutList(getSettings().shortcuts));
    });
    ipcMain.on('local-shortcut:set', async (_event, payload: ShortcutUpdatePayload) => {
        const current = getSettings();
        const { updated, changed } = applyShortcutUpdate(current.shortcuts, payload);
        if (!changed) return;
        await setSettings({ ...current, shortcuts: updated });
    });
};

let token = '';

/** Token clients outside this machine send in X-LaraDumps-Token (`app.token` in laradumps.yaml). */
export const serverToken = (): string => token || getSettings().server_token;

export const setSettings = async (data: Settings) => {
    // A window with a stale copy must not wipe the token: clients would be locked out by a new one.
    if (!data.server_token && token) data = { ...data, server_token: token };
    if (data.server_token) token = data.server_token;
    cached = { ...data };
    fs.writeFileSync(settingsPath, JSON.stringify(data));
};

const unregisterShortcuts = () => Object.keys(getSettings().shortcuts).forEach(removeWindowShortcut);

const clearShortcuts = (event) => {
    unregisterShortcuts();

    event.reply('app:local-shortcut-clear');
};

export const initShortcuts = (event) => {
    unregisterShortcuts();

    for (let key in getSettings().shortcuts) {
        const shortcut: Shortcut = getSettings().shortcuts[key];

        try {
            setWindowShortcut(key, shortcut.keys, (): void => {
                event.reply('app:local-shortcut-execute::' + key);
            });
        } catch (error) {
            console.error('invalid shortcut ' + key, error);
        }
    }
};
let cached: Settings | null = null;

const loadSettings = (): Settings => {
    let settings: Settings = { ...defaultSettings };

    if (fs.existsSync(settingsPath)) {
        try {
            const settingsRaw = fs.readFileSync(settingsPath, 'utf-8');
            settings = { ...defaultSettings, ...JSON.parse(settingsRaw) };
            settings.shortcuts = { ...defaultSettings.shortcuts, ...settings.shortcuts };
        } catch (error) {
            return settings;
        }
    }

    settings.version = app.getVersion();
    if (!settings.server_token) settings.server_token = DEFAULT_SERVER_TOKEN;
    if (!settings.mcp_default_on) Object.assign(settings, { mcp_enabled: true, mcp_default_on: true });

    setSettings(settings);
    return settings;
};

export const getSettings = (): Settings => {
    if (!cached) cached = loadSettings();
    return { ...cached, shortcuts: { ...cached.shortcuts } };
};
