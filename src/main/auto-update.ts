import { autoUpdater, UpdateInfo } from 'electron-updater';
import { BrowserWindow, ipcMain, app, shell } from 'electron';
import { download } from 'electron-dl';
import fs from 'fs';
import path from 'path';
import { getSettings } from './settings';
import {
    selectDmgFile,
    shouldUseDmgForMacUpdate,
    updateChannelConfig,
    type UpdateChannelConfig
} from '../shared/update-channel';

const updateDir = (): string => path.join(app.getPath('temp'), 'laradumps-update');
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

let globalUpdateInfo: UpdateInfo;
let mainWindow: BrowserWindow;
let updateDownloaded = false;
let checkTimer: ReturnType<typeof setInterval> | null = null;
let pendingRestore4x = false;
let silentCheck = false;
let initialized = false;

export const applyUpdateChannel = (
    options: {
        betaChannel?: boolean;
        restoreStable?: boolean;
        version?: string | null;
    } = {}
): UpdateChannelConfig => {
    const config = updateChannelConfig({
        betaChannel: options.betaChannel ?? getSettings().beta_channel,
        restoreStable: options.restoreStable,
        version: options.version ?? app.getVersion()
    });
    autoUpdater.channel = config.channel;
    autoUpdater.allowPrerelease = config.allowPrerelease;
    autoUpdater.allowDowngrade = config.allowDowngrade;
    return config;
};

export const init = async (window: BrowserWindow) => {
    mainWindow = window;
    applyUpdateChannel();

    if (initialized) return;
    initialized = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
        console.log('[AutoUpdater] Checking for updates...');
        if (silentCheck) return;
        mainWindow.webContents.send('autoUpdater:checking-for-update');
    });

    autoUpdater.on('update-available', async (updateInfo: UpdateInfo): Promise<void> => {
        console.log('[AutoUpdater] Update available:', updateInfo.version);
        silentCheck = false;
        if (pendingRestore4x) {
            pendingRestore4x = false;
            if (!/^4\./.test(String(updateInfo.version ?? ''))) {
                mainWindow.webContents.send('autoUpdater:error', 'No 4.x release was found on the latest channel.');
                return;
            }
        }
        globalUpdateInfo = updateInfo;
        mainWindow.webContents.send('autoUpdater:update-available', updateInfo);
    });

    autoUpdater.on('update-not-available', () => {
        console.log('[AutoUpdater] No updates available');
        pendingRestore4x = false;
        if (silentCheck) {
            silentCheck = false;
            return;
        }
        mainWindow.webContents.send('autoUpdater:update-not-available');
    });

    autoUpdater.on('error', (err) => {
        console.error('[AutoUpdater] Error:', err.message);
        pendingRestore4x = false;
        if (silentCheck) {
            silentCheck = false;
            return;
        }
        mainWindow.webContents.send('autoUpdater:error', err.message);
    });

    autoUpdater.on('download-progress', (progress) => {
        console.log('[AutoUpdater] Download progress:', progress.percent);
        mainWindow.webContents.send('autoUpdater:download-progress', progress);
    });

    autoUpdater.on('update-downloaded', async (info: UpdateInfo): Promise<void> => {
        console.log('[AutoUpdater] Update downloaded');
        updateDownloaded = true;
        mainWindow.webContents.send('autoUpdater:update-downloaded', info);
    });

    if (app.isPackaged && !process.windowsStore && !process.env.SNAP && !checkTimer) {
        checkTimer = setInterval(() => {
            if (updateDownloaded) return;
            silentCheck = true;
            void autoUpdater.checkForUpdates().catch(() => {
                silentCheck = false;
            });
        }, UPDATE_CHECK_INTERVAL_MS);
        checkTimer.unref();
    }

    ipcMain.on(
        'main:check-for-updates',
        async (_event, options?: { beta?: boolean; restore4x?: boolean }): Promise<void> => {
            const restoreStable = Boolean(options?.restore4x);
            applyUpdateChannel({
                betaChannel: options?.beta,
                restoreStable,
                version: app.getVersion()
            });
            pendingRestore4x = restoreStable;
            silentCheck = false;

            if (!app.isPackaged && !autoUpdater.forceDevUpdateConfig) {
                pendingRestore4x = false;
                mainWindow.webContents.send('autoUpdater:error', 'Update checks require a packaged app build.');
                return;
            }

            try {
                await autoUpdater.checkForUpdates();
            } catch (err) {
                pendingRestore4x = false;
                const message = err instanceof Error ? err.message : String(err);
                console.error('[AutoUpdater] Check failed:', message);
                mainWindow.webContents.send('autoUpdater:error', message);
            }
        }
    );

    ipcMain.on('main:download-update', async (): Promise<void> => {
        console.log('[AutoUpdater] User requested download');
        silentCheck = false;

        if (process.platform === 'darwin' && shouldUseDmgForMacUpdate(globalUpdateInfo?.version)) {
            await downloadUpdateMacOS();
        } else if (process.platform === 'linux' && !process.env.APPIMAGE) {
            await shell.openExternal('https://github.com/laradumps/app/releases/latest');
            mainWindow.webContents.send('autoUpdater:manual-download');
        } else {
            try {
                await autoUpdater.downloadUpdate();
            } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                console.error('[AutoUpdater] Download failed:', message);
                mainWindow.webContents.send('autoUpdater:error', message);
            }
        }
    });

    ipcMain.on('main:install-update', async (): Promise<void> => {
        console.log('[AutoUpdater] User requested install');

        if (process.platform === 'darwin' && shouldUseDmgForMacUpdate(globalUpdateInfo?.version)) {
            const downloadPath = updateDir();
            const files = globalUpdateInfo.files || [];
            const dmgFile = selectDmgFile(files, process.arch);

            if (dmgFile) {
                const fileName = path.basename(dmgFile.url.split('?')[0]);
                const dmgPath = path.join(downloadPath, fileName);
                if (fs.existsSync(dmgPath)) {
                    await shell.openPath(dmgPath);
                    setTimeout(() => app.quit(), 1000);
                    return;
                }
            }
            mainWindow.webContents.send('autoUpdater:error', 'Downloaded installer package was not found.');
        } else {
            setImmediate(() => autoUpdater.quitAndInstall());
        }
    });
};

const downloadUpdateMacOS = async (): Promise<void> => {
    if (!globalUpdateInfo) return;

    const baseURL = 'https://github.com/laradumps/app/releases/download/';
    const tag = (globalUpdateInfo as any).tag || `v${globalUpdateInfo.version}`;
    const files = globalUpdateInfo.files || [];

    const dmgFile = selectDmgFile(files, process.arch);
    if (!dmgFile) {
        console.error('[AutoUpdater] No DMG file found');
        mainWindow.webContents.send('autoUpdater:error', 'No DMG file found');
        return;
    }

    const downloadURL = dmgFile.url.startsWith('http') ? dmgFile.url : `${baseURL}${tag}/${dmgFile.url}`;
    console.log('[AutoUpdater] Downloading from:', downloadURL);

    try {
        await download(mainWindow, downloadURL, {
            directory: updateDir(),
            overwrite: true,
            onProgress: (progress) => {
                mainWindow.webContents.send('autoUpdater:download-progress', {
                    percent: progress.percent * 100,
                    transferredBytes: progress.transferredBytes,
                    totalBytes: progress.totalBytes
                });
            },
            onCompleted: () => {
                console.log('[AutoUpdater] Download completed');
                updateDownloaded = true;
                mainWindow.webContents.send('autoUpdater:update-downloaded', globalUpdateInfo);
            }
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[AutoUpdater] Download error:', message);
        mainWindow.webContents.send('autoUpdater:error', message);
    }
};
