import { ipcMain } from 'electron';

let kept: string | null = null;

export function registerSessionHandlers(): void {
    ipcMain.on('session.keep', (event, session: unknown): void => {
        kept = typeof session === 'string' ? session : null;
        event.returnValue = true;
    });

    ipcMain.on('session.take', (event): void => {
        event.returnValue = kept;
        kept = null;
    });
}
