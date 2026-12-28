import { BrowserWindow, ipcMain } from 'electron';
import {
    applyLensPlugins,
    installPickedProject,
    listLensPlugins,
    pickProject,
    selectProjectDirectory,
    sendTestDump
} from '../project-setup';
import { readProjectYaml } from '../storage';
import { projectIconUrl } from '../project-icon';
import { projectRuntime } from '../project-checks';

export interface ProjectHandlersDeps {
    getMainWindow: () => BrowserWindow;
}

export function registerProjectHandlers(deps: ProjectHandlersDeps): void {
    ipcMain.on('main:project-setup', async (event, args) => {
        await selectProjectDirectory(deps.getMainWindow(), event, args);
    });

    ipcMain.handle('main:project-icon', (_event, projectPath: unknown) => projectIconUrl(projectPath));

    ipcMain.handle('main:project-runtime', (_event, projectPath: unknown) => projectRuntime(projectPath));

    ipcMain.handle('main:project-pick', () => pickProject(deps.getMainWindow()));

    ipcMain.handle('main:project-install', async (_event, projectPath: string) => {
        const result = await installPickedProject(deps.getMainWindow(), projectPath);
        return result.ok && result.keptConfig ? { ...result, config: readProjectYaml(projectPath) } : result;
    });

    ipcMain.handle('main:project-test-dump', (_event, projectPath: string) => sendTestDump(projectPath));

    ipcMain.handle('main:lens-plugins-list', async (_event, projectPath: string) => {
        return listLensPlugins(projectPath);
    });

    ipcMain.handle('main:lens-plugins-install', async (_event, payload: { projectPath: string; plugins: string[] }) => {
        return applyLensPlugins(payload?.projectPath ?? '', Array.isArray(payload?.plugins) ? payload.plugins : []);
    });
}
