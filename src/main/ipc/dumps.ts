import { BrowserWindow, ipcMain } from 'electron';
import type { DumpMessage } from '../http-server';

export interface DumpHandlersDeps {
    getMainWindow: () => BrowserWindow | undefined;
    dispatchDump: (arg: DumpMessage) => void;
    decrementBadge: () => void;
    incrementBadge: (reset?: boolean) => void;
}

export function registerDumpHandlers(deps: DumpHandlersDeps): void {
    ipcMain.on('dump', (_event: Electron.IpcMainEvent, arg: DumpMessage): void => {
        deps.dispatchDump(arg);
    });

    ipcMain.on('dump_group', (event: Electron.IpcMainEvent, arg): void => {
        event.sender.send('dump_group', arg);
    });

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
