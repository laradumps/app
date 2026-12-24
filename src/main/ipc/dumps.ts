import { BrowserWindow, ipcMain } from 'electron';

export interface DumpHandlersDeps {
    getMainWindow: () => BrowserWindow | undefined;
    decrementBadge: () => void;
    incrementBadge: (reset?: boolean) => void;
}

export function registerDumpHandlers(deps: DumpHandlersDeps): void {
    ipcMain.on('badge-icon.decrement', (): void => {
        deps.decrementBadge();
    });

    ipcMain.on('badge-icon.increment', (_: Electron.IpcMainEvent, args): void => {
        deps.incrementBadge(Boolean(args && args.reset));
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
