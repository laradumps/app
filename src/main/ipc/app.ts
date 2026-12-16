import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron';

export interface AppHandlersDeps {
    getMainWindow: () => BrowserWindow;
}

export function registerAppHandlers(deps: AppHandlersDeps): void {
    ipcMain.on('main:app-version', (event): void => {
        event.reply('main:app-version.reply', { version: app.getVersion() });
    });

    ipcMain.on('native-theme', () => {
        deps.getMainWindow().webContents.send(nativeTheme.shouldUseDarkColors ? 'app:theme-dark' : 'app:theme-light');
    });

    ipcMain.on('platform', (event) => {
        event.reply('platform.reply', process.platform);
    });
}
