import {
    app,
    nativeTheme,
    BrowserWindow,
    Menu,
    BrowserWindowConstructorOptions,
    dialog,
    ipcMain,
    shell,
    screen as electronScreen,
    systemPreferences,
    clipboard,
    autoUpdater as nativeUpdater
} from 'electron';
import {
    describeCrash,
    isTransientNetworkError,
    recordCrash,
    shouldRelaunch,
    takeCrash,
    type Crash
} from './crash-report';
import { autoUpdater } from 'electron-updater';
import { applyLensPlugins, listLensPlugins, selectProjectDirectory } from './project-setup';
import { attachmentPath, externalUrlAllowed } from './external-url';
import { windowsChrome, windowsMaterial } from './window/chrome';
import { windowsTaskbar } from './window/windows-taskbar';
import { appIconPath, applyAppIcon } from './window/app-icon';

import path, { join, resolve } from 'path';
import fs from 'fs';
import * as ssh from './ssh';

import Store from 'electron-store';
import './watcher';
import './ipc';

import * as electronStore from './storage';
import * as electronAutoUpdate from './auto-update';
import * as electronTray from './tray';
import * as electronAutoLaunch from './auto-launch';
import * as settings from './settings';
import * as xdebug from './xdebug';
import * as mcpManager from './mcp-manager';
import * as logTailer from './log-tailer';
import { bindHttpWindow, closeHttpServer, setRendererReady, startHttpServer, type DumpMessage } from './http-server';

import { createMenu } from './main-menu';
import { createScreenWindow, SCREEN_HEIGHT, SCREEN_WIDTH } from './window/screen';
import * as notificationWindow from './window/notification';
import { format } from 'url';
import { LENS_ONLY_TYPES, RETIRED_TYPES, isDumpType } from '../shared/dumpTypes';
import { passesHibernation } from './tray-status';

const isDev: boolean = process.env.NODE_ENV === 'development';
const isMac: boolean = process.platform === 'darwin';

let appQuitting = false;
const keepInMenuBar = (): boolean => isMac && settings.getSettings().menu_bar_mode !== false;
const launchHidden = (): boolean =>
    keepInMenuBar() && (process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin);

app.commandLine.appendSwitch('js-flags', '--expose-gc');
app.commandLine.appendSwitch('enable-precise-memory-info');

// Dev runs as the ad-hoc signed Electron.app, which macOS asks the login password for on every keychain read.
if (isDev) app.commandLine.appendSwitch('use-mock-keychain');

const relaunchOptions = (args?: string[]) => {
    const execPath = process.env.APPIMAGE;
    if (!execPath && !args) return undefined;
    return {
        ...(execPath ? { execPath } : {}),
        ...(args ? { args } : {})
    };
};

if (
    process.platform === 'linux' &&
    process.env.XDG_SESSION_TYPE === 'wayland' &&
    process.env.DISPLAY &&
    !app.commandLine.hasSwitch('ozone-platform')
) {
    app.relaunch(relaunchOptions([...process.argv.slice(1), '--ozone-platform=x11']));
    app.exit(0);
}

const crashFile = (): string => join(app.getPath('userData'), 'last-crash.json');
let lastCrash: Crash | null = null;

const crashOf = (where: Crash['where'], reason: string, detail = ''): Crash => ({
    at: Date.now(),
    where,
    reason,
    detail,
    version: app.getVersion()
});

const showCrash = async (crash: Crash, message: string): Promise<void> => {
    const { checkboxChecked } = await dialog.showMessageBox({
        type: 'warning',
        buttons: ['OK'],
        title: 'LaraDumps',
        message,
        detail: describeCrash(crash),
        checkboxLabel: 'Copy details to the clipboard'
    });
    if (checkboxChecked) clipboard.writeText(describeCrash(crash));
};

process.on('uncaughtException', (error: Error) => {
    if (isTransientNetworkError(error)) {
        console.warn('[main] Ignored transient network error:', error?.message ?? String(error));
        return;
    }
    console.error(error);
    const crash = crashOf('main', error?.message ?? String(error), error?.stack ?? '');
    if (!shouldRelaunch(lastCrash, crash.at)) {
        lastCrash = crash;
        void showCrash(crash, 'LaraDumps hit an error');
        return;
    }
    try {
        recordCrash(crashFile(), crash);
    } catch {}
    app.relaunch(relaunchOptions());
    app.exit(1);
});

process.on('unhandledRejection', (reason: unknown) => {
    if (isTransientNetworkError(reason)) {
        console.warn(
            '[main] Ignored transient network rejection:',
            reason instanceof Error ? reason.message : String(reason)
        );
        return;
    }
    console.error('[main] Unhandled rejection:', reason);
});

// One instance owns port 9191 and laradumps:// links; a second launch hands its link over and exits.
const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.exit(0);

// Packaged builds only: a dev build would take the scheme over from the installed app (use "Install by id" there).
if (app.isPackaged) app.setAsDefaultProtocolClient('laradumps');

let mainWindow: BrowserWindow;
let taskbar: ReturnType<typeof windowsTaskbar> | undefined;

app.on('second-instance', (_event, argv) => {
    if (taskbar?.runAction(argv)) return;
    mainWindow?.show();
    mainWindow?.focus();
});

let badgeCount = 0;
let blurActive = false;
const windowsMap = new Map();

const electronLocalShortcut = require('electron-localshortcut');

function setWindowOpacity(win: BrowserWindow, pct: number): void {
    if (!win || win.isDestroyed()) return;
    win.setOpacity(Math.min(1, Math.max(0.3, (pct ?? 100) / 100)));
}

/** Reduce Transparency / Increase Contrast: the window must stay opaque, setOpacity fades the text too. */
const accessibilityOpaque = (): boolean =>
    nativeTheme.prefersReducedTransparency || nativeTheme.shouldUseHighContrastColors;

function applyWindowOpacity(win: BrowserWindow): void {
    const currentSettings = settings.getSettings();
    const pct = currentSettings.window_blur && !accessibilityOpaque() ? (currentSettings.window_opacity ?? 100) : 100;
    setWindowOpacity(win, pct);
}

const onSomeDisplay = (x: number, y: number): boolean =>
    electronScreen
        .getAllDisplays()
        .some(({ workArea: a }) => x >= a.x && y >= a.y && x < a.x + a.width && y < a.y + a.height);

/** System accent (RRGGBBAA) for focus, selection and the macOS skin; Windows uses it for the Fluent skin. */
const accentColor = (): string | undefined =>
    process.platform === 'win32' || isMac ? systemPreferences.getAccentColor() : undefined;

function createWindow(): BrowserWindow {
    const browserWindowOptions: BrowserWindowConstructorOptions = {
        fullscreen: false,
        // macOS: the green button enters full screen (and Sequoia tiling), as in every other Mac app.
        fullscreenable: isMac,
        width: settings.getSettings().window_width,
        height: settings.getSettings().window_height,
        minWidth: 680,
        minHeight: 680,
        resizable: true,
        alwaysOnTop: false,
        center: true,
        ...(isMac ? { titleBarStyle: 'hiddenInset' as const } : {}),
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            preload: resolve(__dirname, 'preload.cjs')
        },
        show: false,
        icon: appIconPath(settings.getSettings().app_icon)
    };

    windowsChrome(browserWindowOptions);

    if (isMac) {
        browserWindowOptions.trafficLightPosition = { x: 14, y: 14 };
        // Reopen where it was left, if that spot is still on a display.
        const { window_x: x, window_y: y } = settings.getSettings() as { window_x?: number; window_y?: number };
        if (typeof x === 'number' && typeof y === 'number' && onSomeDisplay(x, y)) {
            Object.assign(browserWindowOptions, { x, y, center: false });
        }
    }

    blurActive =
        !!settings.getSettings().window_blur &&
        (isMac || process.platform === 'win32') &&
        !nativeTheme.prefersReducedTransparency;
    if (blurActive) {
        browserWindowOptions.backgroundColor = '#00000000';
        if (isMac) {
            const validModes: BrowserWindowConstructorOptions['vibrancy'][] = [
                'fullscreen-ui',
                'hud',
                'sidebar',
                'under-window'
            ];
            const stored = settings.getSettings().window_blur_mode as BrowserWindowConstructorOptions['vibrancy'];
            browserWindowOptions.vibrancy = validModes.includes(stored) ? stored : 'under-window';
            // Inactive windows lose their material, like every other Mac window.
            browserWindowOptions.visualEffectState = 'followWindow';
        } else {
            browserWindowOptions.backgroundMaterial = windowsMaterial(settings.getSettings().window_blur_mode);
        }
    }

    const window: BrowserWindow = new BrowserWindow(browserWindowOptions);

    window.setMenuBarVisibility(false);

    applyWindowOpacity(window);

    const qs = `screen=default${blurActive ? '&blur=1' : ''}`;
    window.loadURL(
        isDev
            ? `http://localhost:4999?${qs}`
            : format({
                  pathname: join(__dirname, 'app', 'index.html'),
                  protocol: 'file:',
                  slashes: true
              }) + `?${qs}`
    );

    window.on('moved', (): void => {
        if (!isMac) return;
        const [window_x, window_y] = window.getPosition();
        settings.setSettings({ ...settings.getSettings(), window_x, window_y });
    });

    window.on('resize', (): void => {
        const [width, height] = window.getSize();
        settings.setSettings({
            ...settings.getSettings(),
            window_width: width,
            window_height: height
        });
    });

    // DevTools fires did-start-loading and the page does not remount, so renderer:ready
    // would stay false and dumps would sit in the buffer.
    window.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
        if (isMainFrame && !isInPlace) setRendererReady(false);
    });

    window.webContents.on('render-process-gone', (_event, details) => {
        if (details.reason === 'clean-exit') return;
        const crash = crashOf('window', details.reason, `Exit code ${details.exitCode}`);
        const reopen = shouldRelaunch(lastCrash, crash.at);
        lastCrash = crash;
        if (reopen && !window.isDestroyed()) window.reload();
        void showCrash(
            crash,
            reopen ? 'The LaraDumps window stopped and was reopened' : 'The LaraDumps window stopped again'
        );
    });

    window.webContents.on('did-finish-load', async () => {
        try {
            window.webContents.send('init.reply', {
                settings: settings.getSettings(),
                blurActive,
                accentColor: accentColor()
            });

            window.show();
        } catch (error) {}
    });

    void electronAutoUpdate.init(window);

    electronLocalShortcut.register('CommandOrControl+Shift+X', (): void => {
        mainWindow.webContents.send('xdebug-connector::disconnect');
        mainWindow.reload();
    });

    const hidden = launchHidden();
    if (hidden) app.dock?.hide();

    window.on('show', () => {
        if (isMac && app.dock && !app.dock.isVisible()) void app.dock.show().then(() => window.focus());
    });

    window.once('ready-to-show', (): void => {
        if (!hidden) {
            window.show();
            window.focus();
        }
        taskbar?.thumbar();

        if (isDev) {
            setTimeout(() => window.webContents.openDevTools({ mode: 'detach' }), 400);
        }
    });

    return window;
}

function revealDump(id: string, screen: string): void {
    const detached: BrowserWindow | undefined = windowsMap.get(screen);
    const target = detached && !detached.isDestroyed() ? detached : mainWindow;
    if (!target || target.isDestroyed()) return;
    target.show();
    target.focus();
    target.webContents.send('tray:reveal-dump', { id, screen });
}

function dispatchDump(arg: DumpMessage): void {
    if (!arg || !isDumpType(arg.type)) {
        if (RETIRED_TYPES.includes(arg?.type) || LENS_ONLY_TYPES.includes(arg?.type)) return;
        console.warn('Ignoring dump with unknown "type":', arg?.type);
        return;
    }

    if (!mainWindow || mainWindow.isDestroyed()) return;

    const hibernating = electronTray.isHibernating();
    if (hibernating) {
        if (!passesHibernation(arg.type)) return;
        if (arg.content?.auto_invoke_app) arg.content.auto_invoke_app = false;
    }

    mainWindow.webContents.send(arg.type, arg);

    if (isMac && !hibernating && arg.type === 'dump' && settings.getSettings().show_dump_notifications) {
        notificationWindow.push(arg);
    }
}

ipcMain.on('dump', (_event: Electron.IpcMainEvent, arg: DumpMessage): void => {
    dispatchDump(arg);
});

ipcMain.on('dump_group', (event: Electron.IpcMainEvent, arg): void => {
    event.sender.send('dump_group', arg);
});

ipcMain.on('badge-icon.decrement', (_: Electron.IpcMainEvent, args): void => {
    if (badgeCount > 0) {
        badgeCount -= 1;
    }

    setBadgeCount(badgeCount);
});

ipcMain.on('badge-icon.increment', (_: Electron.IpcMainEvent, args): void => {
    if (args && args.reset) {
        badgeCount = 0;
    } else {
        badgeCount += 1;
    }

    setBadgeCount(badgeCount);
});

function setBadgeCount(count: number): void {
    try {
        app.setBadgeCount(badgeCount);
        taskbar?.badge(badgeCount);
    } catch (error) {
        console.error('Error setting app badge:', error);
    }
}
function sendScreenWindowUpdate(screen, payload, logs, append?, limit?) {
    const screenWindow = windowsMap.get(screen);
    try {
        if (screenWindow && !screenWindow.isDestroyed() && screenWindow.webContents) {
            screenWindow.webContents.send('app:screen-window-update', append ? { append, limit } : { payload, logs });
        }
    } catch (e) {}
}

ipcMain.on('send-screen-window-update', (event, args) => {
    sendScreenWindowUpdate(args.screen, args.payload, args.logs, args.append, args.limit);
});

ipcMain.on('screen-dumps:remove', (_event, args) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screen-dumps:remove', args);
});

ipcMain.on('saved-dumps:remove', (event, args) => {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('saved-dumps:remove', args);
        }
    } catch (e) {
        console.warn('Failed to relay saved-dumps:remove', String(e));
    }
});

ipcMain.on('reload', () => {
    mainWindow.webContents.send('xdebug-connector::disconnect');
    setBadgeCount(0);
    mainWindow.reload();
});

ipcMain.on('screen-window:show', (event, arg) => {
    let screenWindow: BrowserWindow;
    const screenExist = windowsMap.has(arg.screen);

    if (!screenExist) {
        screenWindow = createScreenWindow(mainWindow, arg.screen);
        if (arg.position.length > 0) {
            !screenWindow.isDestroyed() && screenWindow.setPosition(arg.position.x, arg.position.y);
        } else {
            const { screen } = require('electron');
            const displays = screen.getAllDisplays();
            const externalDisplay = displays.find((d) => d.id !== screen.getPrimaryDisplay().id);

            if (externalDisplay) {
                const { x, y, width, height } = externalDisplay.bounds;
                const windowWidth = SCREEN_WIDTH;
                const windowHeight = SCREEN_HEIGHT;
                const newX = x + (width - windowWidth) / 2;
                const newY = y + (height - windowHeight) / 2;
                !screenWindow.isDestroyed() &&
                    screenWindow.setBounds({ x: newX, y: newY, width: windowWidth, height: windowHeight });
            } else {
                !screenWindow.isDestroyed() && screenWindow.center();
            }
        }
    } else {
        screenWindow = windowsMap.get(arg.screen);
        if (!screenWindow || screenWindow.isDestroyed()) {
            screenWindow = createScreenWindow(mainWindow, arg.screen);
        }
    }

    if (!screenWindow.isDestroyed() && !screenWindow.isVisible()) {
        screenWindow.show();
    }

    if (!screenWindow.isDestroyed() && isDev) {
        screenWindow.webContents.openDevTools();
    }

    windowsMap.set(arg.screen, screenWindow);

    const sendEnableMessage = () => {
        if (!screenWindow.isDestroyed()) {
            screenWindow.webContents.send('app:screen-window-enable', {
                screen: arg.screen,
                payload: arg.payload,
                logs: arg.logs || {}
            });
        }
    };

    if (!screenWindow.isDestroyed()) {
        screenExist ? sendEnableMessage() : screenWindow.webContents.once('did-finish-load', () => sendEnableMessage());
    }

    screenWindow.on('closed', () => {
        windowsMap.delete(arg.screen);
        try {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('screen-window:closed', arg.screen);
            }
        } catch (e) {}
    });
});

function showServerFailed(code: string, message: string, port: number): void {
    let detail = `${message}\n\nDumps will not be received until LaraDumps can listen on port ${port}.`;

    if (code === 'EADDRINUSE') {
        detail = `Another program is already using port ${port}. Close it and restart LaraDumps.`;
    } else if (code === 'EACCES' && process.platform === 'win32') {
        detail = [
            `Port ${port} is inside a range reserved by Windows (WinNAT / Hyper-V).`,
            'List the reserved ranges with:\nnetsh interface ipv4 show excludedportrange protocol=tcp',
            'To release them, run as administrator:\nnet stop winnat\nnet start winnat',
            'Then restart LaraDumps.'
        ].join('\n\n');
    }

    dialog.showMessageBox(mainWindow, {
        type: 'error',
        title: 'LaraDumps',
        message: `LaraDumps could not start on port ${port}`,
        detail
    });
}

if (primaryInstance) {
    startHttpServer({
        onDump: dispatchDump,
        onListenError: (err) => app.whenReady().then(() => showServerFailed(err.code, err.message, 9191)),
        token: settings.serverToken
    });
}

app.whenReady().then(async (): Promise<void> => {
    lastCrash = takeCrash(crashFile());
    if (lastCrash) void showCrash(lastCrash, 'LaraDumps restarted after an error');
    taskbar = windowsTaskbar(() => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined));
    mainWindow = createWindow();
    if (isMac && settings.getSettings().app_icon !== 'classic') applyAppIcon(settings.getSettings().app_icon);
    bindHttpWindow(() => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null));

    await xdebug.init(mainWindow);
    await settings.init();
    await logTailer.init(mainWindow);
    await notificationWindow.init(mainWindow);
    await electronAutoLaunch.init();
    await electronStore.init();
    await ssh.init();
    await mcpManager.init();

    await createMenu();

    mainWindow.on('minimize', (event: Event): void => {
        event.preventDefault();
        if (isMac) {
            mainWindow.hide();
        }
    });

    mainWindow.on('restore', () => {
        mainWindow.show();
    });

    // @ts-ignore
    mainWindow.on('close', function (event: Event): void {
        if (!appQuitting && keepInMenuBar()) {
            event.preventDefault();
            mainWindow.hide();
            if (!BrowserWindow.getAllWindows().some((win) => win !== mainWindow && win.isVisible())) app.dock?.hide();
            return;
        }
        closeHttpServer();
    });

    mainWindow.on('closed', (): void => {
        setRendererReady(false);
        mcpManager.stopMcpServer();
        app.exit(0);
    });

    if (!isDev && app.isPackaged && !process.windowsStore && !process.env.SNAP) {
        void autoUpdater.checkForUpdates().catch((err: unknown) => {
            if (!isTransientNetworkError(err)) {
                console.warn('[AutoUpdater] Startup check failed:', err instanceof Error ? err.message : String(err));
            }
        });
    }

    await electronTray.init(mainWindow, revealDump);
});

nativeUpdater.on('before-quit-for-update', () => {
    appQuitting = true;
});

app.on('before-quit', (): void => {
    appQuitting = true;
    closeHttpServer();
});

app.on('window-all-closed', (): void => {
    app.quit();
});

app.on('activate', (): void => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
        return;
    }
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible() && process.uptime() > 5) mainWindow.show();
});

ipcMain.on('main:get-ide-handler', (): void => {
    const jsonFilePath = path.join(app.getAppPath(), './src/renderer/ide-handle-support.json');

    fs.readFile(jsonFilePath, 'utf8', (err, data) => {
        if (err) {
            // eslint-disable-next-line no-console
            console.error('An error occurred while reading the JSON file:', err);
            return;
        }

        const parsedData = JSON.parse(data);

        mainWindow.webContents.send('app:ide-handler', parsedData);
    });
});

ipcMain.on('mail-preview::show-context-menu', (event) => {
    const template = [
        {
            label: 'Inspect',
            click: () => {
                const win = BrowserWindow.fromWebContents(event.sender);
                if (win) {
                    win.webContents.openDevTools();
                }
            }
        }
    ];
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: BrowserWindow.fromWebContents(event.sender) });
});

const zoomStore = new Store<{ zoomLevel?: number }>({ name: 'zoom' });

function legacyZoomLevel(): number {
    try {
        return Number(
            JSON.parse(fs.readFileSync(join(app.getPath('userData'), 'storage', 'zoomLevel.json'), 'utf-8')).value
        );
    } catch {
        return 1.0;
    }
}

ipcMain.on('main:update-zoom-level', (event, value): void => {
    zoomStore.set('zoomLevel', Number(value));
});

ipcMain.on('get-icon', (event, args) => {
    event.reply('icon', resolve(__dirname, 'icon.png'));
});

ipcMain.on('zoom-level', (): void => {
    const zoomFactor = zoomStore.get('zoomLevel') ?? legacyZoomLevel();

    mainWindow.webContents.send('zoom-level.reply', zoomFactor > 0 ? zoomFactor : 1.0);
});

function openExternalSafe(url: unknown): void {
    if (!externalUrlAllowed(url)) {
        console.warn('Blocked openExternal for', url);
        return;
    }

    shell.openExternal(String(url)).catch((error) => console.error('openExternal failed:', error));
}

ipcMain.on('main:openLink', (event: Electron.IpcMainEvent, url: unknown): void => {
    openExternalSafe(url);
});

ipcMain.on('main:revealAttachment', (event: Electron.IpcMainEvent, path: unknown): void => {
    const file = attachmentPath(path);
    if (file) shell.showItemInFolder(file);
});

app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, url) => {
        if (!/^(https?|file|data|blob):/i.test(url)) return;

        const target = new URL(url);
        const current = URL.canParse(contents.getURL()) ? new URL(contents.getURL()) : null;
        if (
            current &&
            target.protocol === current.protocol &&
            target.host === current.host &&
            target.pathname === current.pathname
        )
            return;

        event.preventDefault();

        if (/^https?:/i.test(url)) openExternalSafe(url);
    });

    contents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('blob:')) {
            return {
                action: 'allow',
                overrideBrowserWindowOptions: {
                    webPreferences: {
                        nodeIntegration: false,
                        contextIsolation: true,
                        sandbox: true,
                        preload: undefined
                    }
                }
            };
        }

        openExternalSafe(url);

        return { action: 'deny' };
    });
});

ipcMain.on('main:toggle-always-on-top', (event, arg) => {
    setTimeout(() => mainWindow.setAlwaysOnTop(arg), 200);
});

ipcMain.on('main:set-traffic-lights-position', (event, position: unknown) => {
    if (
        process.platform !== 'darwin' ||
        !mainWindow ||
        mainWindow.isDestroyed() ||
        event.sender !== mainWindow.webContents ||
        !position ||
        typeof position !== 'object'
    ) {
        return;
    }

    const { x, y } = position as { x?: unknown; y?: unknown };
    if (
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 ||
        y < 0 ||
        x > 100 ||
        y > 100
    ) {
        return;
    }

    mainWindow.setWindowButtonPosition({ x, y });
});

ipcMain.on('main:set-window-opacity', (_event, value: number): void => {
    setWindowOpacity(mainWindow, accessibilityOpaque() ? 100 : value);
});

ipcMain.on('main:is-always-on-top', (event): void => {
    event.reply('main:is-always-on-top', { is_always_on_top: mainWindow.isAlwaysOnTop() });
});

ipcMain.on('main:relaunch-for-blur', (): void => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        buttons: ['Restart now', 'Later'],
        defaultId: 0,
        cancelId: 1,
        title: 'LaraDumps',
        message: 'Window transparency change',
        detail: 'LaraDumps needs to restart to apply the window transparency. Current dumps will be cleared.'
    });

    if (choice === 0) {
        app.relaunch(relaunchOptions());
        app.exit(0);
    }
});

ipcMain.on('main:app-version', (event): void => {
    event.reply('main:app-version.reply', { version: app.getVersion() });
});

ipcMain.on('main:show', (): void => {
    mainWindow.show();
});

ipcMain.on('main:dialog', async (event, arg): void => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        buttons: arg.buttons,
        title: arg.title,
        message: arg.message
    });

    await mainWindow.webContents.send('main:dialog-choice', choice);
});

ipcMain.on('main:check-upload', async (): Promise<void> => {
    if (!isMac && (process.platform !== 'linux' || process.env.APPIMAGE)) {
        try {
            await autoUpdater.downloadUpdate();
            return;
        } catch (err) {
            console.error('[AutoUpdater] Download failed:', err instanceof Error ? err.message : String(err));
        }
    }
    await shell.openExternal('https://github.com/laradumps/app/releases/latest');
});

ipcMain.on('native-theme', () => {
    mainWindow.webContents.send(nativeTheme.shouldUseDarkColors ? 'app:theme-dark' : 'app:theme-light');
});

let systemDark = nativeTheme.shouldUseDarkColors;
nativeTheme.on('updated', () => {
    // Reduce Transparency / Increase Contrast toggled while running.
    applyWindowOpacity(mainWindow);
    if (nativeTheme.shouldUseDarkColors === systemDark) return;
    systemDark = nativeTheme.shouldUseDarkColors;
    mainWindow.webContents.send(systemDark ? 'app:theme-dark' : 'app:theme-light');
});

// The user picks another accent in System Settings › Appearance.
if (isMac) {
    systemPreferences.subscribeNotification('AppleColorPreferencesChangedNotification', () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:accent-color', accentColor());
    });
}

ipcMain.on('platform', (event, args) => {
    event.reply('platform.reply', process.platform);
});

ipcMain.on('choose-file', async (event) => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile']
    });

    if (!result.canceled && result.filePaths.length > 0) {
        event.sender.send('choose-file-response', result.filePaths[0]);
    }
});

ipcMain.on('main:project-setup', async (event, args) => {
    await selectProjectDirectory(mainWindow, event, args);
});

ipcMain.handle('main:lens-plugins-list', async (_event, projectPath: string) => {
    return listLensPlugins(projectPath);
});

ipcMain.handle('main:lens-plugins-install', async (_event, payload: { projectPath: string; plugins: string[] }) => {
    return applyLensPlugins(payload?.projectPath ?? '', Array.isArray(payload?.plugins) ? payload.plugins : []);
});
