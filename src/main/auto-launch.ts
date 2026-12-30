import { ipcMain } from 'electron';
import { setLoginItem } from './login-item';

const isDev: boolean = process.env.NODE_ENV === 'development';

export const init = async () => {
    if (isDev) {
        return;
    }

    ipcMain.on('set-auto-launch', (event: Electron.IpcMainEvent, arg): void => {
        setLoginItem(arg.value !== 'disabled').catch((error) => console.error('Auto launch failed', error));
    });
};
