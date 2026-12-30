import { app, BrowserWindow, dialog, ipcMain, screen as electronScreen } from 'electron';
import fs from 'fs';
import { join } from 'path';
import { JsonStore } from '../json-store';
import { isMac } from '../platform';
import { screenWindowKey } from '../../shared/project-path';
import { createScreenWindow, SCREEN_HEIGHT, SCREEN_WIDTH } from '../window/screen';

const zoomStore = new JsonStore<{ zoomLevel?: number }>(join(app.getPath('userData'), 'zoom.json'));

function legacyZoomLevel(): number {
    try {
        return Number(
            JSON.parse(fs.readFileSync(join(app.getPath('userData'), 'storage', 'zoomLevel.json'), 'utf-8')).value
        );
    } catch {
        return 1.0;
    }
}

export interface WindowHandlersDeps {
    getMainWindow: () => BrowserWindow;
    windowsMap: Map<string, BrowserWindow>;
    isDev: boolean;
    setWindowOpacity: (win: BrowserWindow, pct: number) => void;
    accessibilityOpaque: () => boolean;
    relaunchOptions: (args?: string[]) => { execPath?: string; args?: string[] } | undefined;
}

export function registerWindowHandlers(deps: WindowHandlersDeps): void {
    const sendScreenWindowUpdate = (key: string, payload: unknown, logs: unknown, append?: unknown, limit?: unknown) => {
        const screenWindow = deps.windowsMap.get(key);
        try {
            if (screenWindow && !screenWindow.isDestroyed() && screenWindow.webContents) {
                screenWindow.webContents.send('app:screen-window-update', append ? { append, limit } : { payload, logs });
            }
        } catch {}
    };

    ipcMain.on('send-screen-window-update', (_event, args) => {
        sendScreenWindowUpdate(screenWindowKey(args.screen, args.project), args.payload, args.logs, args.append, args.limit);
    });

    const openScreenWindow = (screen: string, project = ''): BrowserWindow => {
        const key = screenWindowKey(screen, project);
        const screenWindow = createScreenWindow(screen, project);
        const primary = electronScreen.getPrimaryDisplay().id;
        const external = electronScreen.getAllDisplays().find((display) => display.id !== primary);

        if (external) {
            const { x, y, width, height } = external.bounds;
            screenWindow.setBounds({
                x: x + (width - SCREEN_WIDTH) / 2,
                y: y + (height - SCREEN_HEIGHT) / 2,
                width: SCREEN_WIDTH,
                height: SCREEN_HEIGHT
            });
        } else {
            screenWindow.center();
        }

        screenWindow.on('closed', () => {
            deps.windowsMap.delete(key);
            const mainWindow = deps.getMainWindow();
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('screen-window:closed', { screen, project });
            }
        });

        deps.windowsMap.set(key, screenWindow);
        return screenWindow;
    };

    ipcMain.on('screen-window:show', (_event, arg) => {
        const existing = deps.windowsMap.get(screenWindowKey(arg.screen, arg.project));
        const screenWindow = existing ?? openScreenWindow(arg.screen, arg.project);

        if (!screenWindow.isVisible()) screenWindow.show();
        if (deps.isDev) screenWindow.webContents.openDevTools();

        const enable = () =>
            screenWindow.webContents.send('app:screen-window-enable', {
                screen: arg.screen,
                payload: arg.payload,
                logs: arg.logs || {}
            });

        if (existing) enable();
        else screenWindow.webContents.once('did-finish-load', enable);
    });

    ipcMain.on('main:toggle-always-on-top', (_event, arg) => {
        const mainWindow = deps.getMainWindow();
        setTimeout(() => mainWindow.setAlwaysOnTop(arg), 200);
    });

    ipcMain.on('main:set-traffic-lights-position', (event, position: unknown) => {
        const mainWindow = deps.getMainWindow();
        if (
            !isMac ||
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
        const mainWindow = deps.getMainWindow();
        deps.setWindowOpacity(mainWindow, deps.accessibilityOpaque() ? 100 : value);
    });

    ipcMain.on('main:is-always-on-top', (event): void => {
        const mainWindow = deps.getMainWindow();
        event.reply('main:is-always-on-top', { is_always_on_top: mainWindow.isAlwaysOnTop() });
    });

    ipcMain.on('main:relaunch-for-blur', (): void => {
        const mainWindow = deps.getMainWindow();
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
            app.relaunch(deps.relaunchOptions());
            app.exit(0);
        }
    });

    ipcMain.on('main:show', (): void => {
        deps.getMainWindow().show();
    });

    ipcMain.on('main:update-zoom-level', (_event, value): void => {
        zoomStore.set('zoomLevel', Number(value));
    });

    ipcMain.on('zoom-level', (): void => {
        const zoomFactor = zoomStore.get('zoomLevel') ?? legacyZoomLevel();
        deps.getMainWindow().webContents.send('zoom-level.reply', zoomFactor > 0 ? zoomFactor : 1.0);
    });
}
