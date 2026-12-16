import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { resolve } from 'path';
import { isLinux, isMac } from '../platform';

export interface AppHandlersDeps {
    getMainWindow: () => BrowserWindow;
    mainDir: string;
}

export function registerAppHandlers(deps: AppHandlersDeps): void {
    ipcMain.on('get-icon', (event) => {
        event.reply('icon', resolve(deps.mainDir, 'icon.png'));
    });

    ipcMain.on('main:app-version', (event): void => {
        event.reply('main:app-version.reply', { version: app.getVersion() });
    });

    ipcMain.on('main:check-upload', async (): Promise<void> => {
        if (!isMac && (!isLinux || process.env.APPIMAGE)) {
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
        deps.getMainWindow().webContents.send(nativeTheme.shouldUseDarkColors ? 'app:theme-dark' : 'app:theme-light');
    });

    ipcMain.on('platform', (event) => {
        event.reply('platform.reply', process.platform);
    });
}
