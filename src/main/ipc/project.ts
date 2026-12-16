import { BrowserWindow, ipcMain } from 'electron';
import { applyLensPlugins, listLensPlugins, selectProjectDirectory } from '../project-setup';

export interface ProjectHandlersDeps {
    getMainWindow: () => BrowserWindow;
}

export function registerProjectHandlers(deps: ProjectHandlersDeps): void {
    ipcMain.on('main:project-setup', async (event, args) => {
        await selectProjectDirectory(deps.getMainWindow(), event, args);
    });

    ipcMain.handle('main:lens-plugins-list', async (_event, projectPath: string) => {
        return listLensPlugins(projectPath);
    });

    ipcMain.handle('main:lens-plugins-install', async (_event, payload: { projectPath: string; plugins: string[] }) => {
        return applyLensPlugins(payload?.projectPath ?? '', Array.isArray(payload?.plugins) ? payload.plugins : []);
    });
}
