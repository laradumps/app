import { BrowserWindow, ipcMain } from 'electron';

export interface DumpHandlersDeps {
    getMainWindow: () => BrowserWindow | undefined;
    setBadgeCount: (count: number) => void;
}

export function registerDumpHandlers(deps: DumpHandlersDeps): void {
    ipcMain.on('badge-icon.set', (_event, count: number): void => {
        deps.setBadgeCount(count);
    });

    ipcMain.on('screen-dumps:remove', (_event, args): void => {
        const mainWindow = deps.getMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screen-dumps:remove', args);
    });

    ipcMain.on('saved-dumps:remove', (_event, args): void => {
        try {
            const mainWindow = deps.getMainWindow();
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('saved-dumps:remove', args);
            }
        } catch (e) {
            console.warn('Failed to relay saved-dumps:remove', String(e));
        }
    });
}
