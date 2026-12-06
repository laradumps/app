import { BrowserWindow, ipcMain, IpcMainEvent } from 'electron';
import XDebugServer from './xdebug-server';
import { getBreakpoints } from './watcher';
import { readSourceFile } from './source-file';
import { readProjectYaml } from './storage';
import { buildCopyToAiPrompt, detectXdebugEnvironment, runXdebugAutoSetup, setDockerXdebugMode } from './xdebug-setup';
import type { XdebugMode } from './tray-status';

const xdebugServer = XDebugServer.getInstance();

const DEFAULTS = {
    workdir: '',
    project_path: '',
    separator: '/',
    wsl_config: '',
    client_host: '0.0.0.0',
    client_port: 9003
};

let armedProject = '';
let modeQueue: Promise<unknown> = Promise.resolve();
let listening = false;
let containerMode: XdebugMode = 'off';

export const xdebugState = () => ({ listening, mode: containerMode });

const switchMode = (mainWindow: BrowserWindow, projectPath: string, mode: 'debug' | 'off') => {
    const notify = (state: 'applying' | 'failed') => {
        containerMode = state === 'failed' ? 'failed' : mode === 'debug' ? 'arming' : 'disarming';
        if (!mainWindow.isDestroyed()) mainWindow.webContents.send('xdebug:mode', { mode, state });
    };
    modeQueue = modeQueue
        .then(() => setDockerXdebugMode(projectPath, mode, () => notify('applying')))
        .then((result) => (result === 'failed' ? notify('failed') : (containerMode = mode)))
        .catch(() => notify('failed'));
};

export const init = async (mainWindow: BrowserWindow) => {
    ipcMain.on('send-xdebug-command', (event, command) => {
        try {
            xdebugServer.sendCommand(command);
        } catch (error) {
            event.reply('xdebug-error', error.message);
        }
    });

    ipcMain.handle('read-file', (_event, filePath: unknown) => readSourceFile(filePath));

    ipcMain.handle('xdebug:get-breakpoints', () => getBreakpoints());

    ipcMain.handle('xdebug:detect', async (_event, applicationPath: string) => {
        let wslConfig = '';
        let expectedPort = DEFAULTS.client_port;
        try {
            if (applicationPath) {
                const { project = {}, xdebug } = readProjectYaml(applicationPath);
                wslConfig = project.wsl ?? '';
                expectedPort = xdebug?.client_port ?? DEFAULTS.client_port;
            }
        } catch {}

        const info = await detectXdebugEnvironment(applicationPath || '', { wslConfig, expectedPort });
        return {
            info,
            aiPrompt: buildCopyToAiPrompt(info, [])
        };
    });

    ipcMain.handle('xdebug:setup', async (event, applicationPath: string) => {
        let wslConfig = '';
        let expectedPort = DEFAULTS.client_port;
        let clientHost = DEFAULTS.client_host;
        try {
            if (applicationPath) {
                const { project = {}, xdebug } = readProjectYaml(applicationPath);
                wslConfig = project.wsl ?? '';
                expectedPort = xdebug?.client_port ?? DEFAULTS.client_port;
                clientHost = xdebug?.client_host ?? DEFAULTS.client_host;
            }
        } catch {}

        return runXdebugAutoSetup(applicationPath || '', {
            wslConfig,
            expectedPort,
            onProgress: (steps) => {
                if (!event.sender.isDestroyed()) {
                    event.sender.send('xdebug:setup-progress', steps);
                }
            },
            probeConnection: (port) => xdebugServer.probeConnection(port, clientHost)
        });
    });

    ipcMain.on('connect-xdebug', (event) => event.reply('xdebug-connected', true));

    ipcMain.on('disconnect-xdebug', (event) => {
        xdebugServer.closeClient();
        listening = false;
        event.reply('xdebug-disconnected');
        if (armedProject) switchMode(mainWindow, armedProject, 'off');
        armedProject = '';
    });

    ipcMain.on('main:setting-get-xdebug-environments', (event: IpcMainEvent, applicationPath: string): void => {
        try {
            const { project = {}, xdebug } = readProjectYaml(applicationPath);

            const config = {
                workdir: project.workdir,
                project_path: project.path,
                separator: project.separator ?? DEFAULTS.separator,
                wsl_config: project.wsl,
                client_host: xdebug?.client_host ?? DEFAULTS.client_host,
                client_port: xdebug?.client_port ?? DEFAULTS.client_port
            };

            xdebugServer.startClient(mainWindow, config);
            listening = true;
            event.reply('settings:env-xdebug-file-contents', config);
            if (applicationPath) {
                armedProject = applicationPath;
                switchMode(mainWindow, applicationPath, 'debug');
            }
        } catch (e) {
            console.error(e);
            xdebugServer.startClient(mainWindow, DEFAULTS);
            listening = true;
            event.reply('settings:env-xdebug-file-contents');
        }
    });
};
