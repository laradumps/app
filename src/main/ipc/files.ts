import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { attachmentPath, externalUrlAllowed } from '../external-url';

export function openExternalSafe(url: unknown): void {
    if (!externalUrlAllowed(url)) {
        console.warn('Blocked openExternal for', url);
        return;
    }

    shell.openExternal(String(url)).catch((error) => console.error('openExternal failed:', error));
}

export interface FileHandlersDeps {
    getMainWindow: () => BrowserWindow;
}

export function registerFileHandlers(deps: FileHandlersDeps): void {
    ipcMain.on('main:openLink', (_event: Electron.IpcMainEvent, url: unknown): void => {
        openExternalSafe(url);
    });

    ipcMain.on('main:revealAttachment', (_event: Electron.IpcMainEvent, filePath: unknown): void => {
        const file = attachmentPath(filePath);
        if (file) shell.showItemInFolder(file);
    });

    ipcMain.on('main:dialog', async (_event, arg): Promise<void> => {
        const mainWindow = deps.getMainWindow();
        const choice = dialog.showMessageBoxSync(mainWindow, {
            type: 'question',
            buttons: arg.buttons,
            title: arg.title,
            message: arg.message
        });

        await mainWindow.webContents.send('main:dialog-choice', choice);
    });

    ipcMain.on('choose-file', async (event) => {
        const result = await dialog.showOpenDialog({
            properties: ['openFile']
        });

        if (!result.canceled && result.filePaths.length > 0) {
            event.sender.send('choose-file-response', result.filePaths[0]);
        }
    });
}
