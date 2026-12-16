import { app, BrowserWindow, dialog, ipcMain, screen as electronScreen } from 'electron';
import fs from 'fs';
import { join } from 'path';
import Store from 'electron-store';
import { isMac } from '../platform';
import { createScreenWindow, SCREEN_HEIGHT, SCREEN_WIDTH } from '../window/screen';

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

export interface WindowHandlersDeps {
    getMainWindow: () => BrowserWindow;
    windowsMap: Map<string, BrowserWindow>;
    isDev: boolean;
    resetBadge: () => void;
    setWindowOpacity: (win: BrowserWindow, pct: number) => void;
    accessibilityOpaque: () => boolean;
    relaunchOptions: (args?: string[]) => { execPath?: string; args?: string[] } | undefined;
}

export function registerWindowHandlers(deps: WindowHandlersDeps): void {
    const sendScreenWindowUpdate = (screen: string, payload: unknown, logs: unknown, append?: unknown, limit?: unknown) => {
        const screenWindow = deps.windowsMap.get(screen);
        try {
            if (screenWindow && !screenWindow.isDestroyed() && screenWindow.webContents) {
                screenWindow.webContents.send('app:screen-window-update', append ? { append, limit } : { payload, logs });
            }
        } catch {}
    };

    ipcMain.on('send-screen-window-update', (_event, args) => {
        sendScreenWindowUpdate(args.screen, args.payload, args.logs, args.append, args.limit);
    });

    ipcMain.on('screen-window:show', (_event, arg) => {
        const mainWindow = deps.getMainWindow();
        let screenWindow: BrowserWindow;
        const screenExist = deps.windowsMap.has(arg.screen);

        if (!screenExist) {
            screenWindow = createScreenWindow(mainWindow, arg.screen);
            if (arg.position.length > 0) {
                !screenWindow.isDestroyed() && screenWindow.setPosition(arg.position.x, arg.position.y);
            } else {
                const displays = electronScreen.getAllDisplays();
                const externalDisplay = displays.find((d) => d.id !== electronScreen.getPrimaryDisplay().id);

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
            screenWindow = deps.windowsMap.get(arg.screen)!;
            if (!screenWindow || screenWindow.isDestroyed()) {
                screenWindow = createScreenWindow(mainWindow, arg.screen);
            }
        }

        if (!screenWindow.isDestroyed() && !screenWindow.isVisible()) {
            screenWindow.show();
        }

        if (!screenWindow.isDestroyed() && deps.isDev) {
            screenWindow.webContents.openDevTools();
        }

        deps.windowsMap.set(arg.screen, screenWindow);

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
            deps.windowsMap.delete(arg.screen);
            try {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('screen-window:closed', arg.screen);
                }
            } catch {}
        });
    });

    ipcMain.on('reload', () => {
        const mainWindow = deps.getMainWindow();
        mainWindow.webContents.send('xdebug-connector::disconnect');
        deps.resetBadge();
        mainWindow.reload();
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
