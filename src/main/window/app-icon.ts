import { app, BrowserWindow, ipcMain, nativeImage } from 'electron';
import { resolve } from 'path';
import { APP_ICONS, appIcon, type AppIcon } from '../../shared/settings/app-icon';

const isMac = process.platform === 'darwin';

export const appIconPath = (stored: unknown): string =>
    resolve(__dirname, 'app-icons', `${appIcon(stored)}${isMac ? '-mac' : ''}.png`);

export function applyAppIcon(stored: unknown): void {
    const image = nativeImage.createFromPath(appIconPath(stored));
    if (isMac) return app.dock?.setIcon(image);
    for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.setIcon(image);
    }
}

ipcMain.on('main:set-app-icon', (_event, value: unknown) => {
    if (APP_ICONS.includes(value as AppIcon)) applyAppIcon(value);
});
