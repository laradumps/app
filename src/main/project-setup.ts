import { app, BrowserWindow, dialog, IpcMainEvent, Notification } from 'electron';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { exec, execSync } from 'child_process';
import { Logger } from './logger/logger';
import { IpcLogDriver } from './logger/ipc-log-driver';
import { ConsoleLogDriver } from './logger/console-log-driver';
import { withFileMovedAside } from './config-backup';
import {
    failureDetail,
    inspectProject,
    isCommandMissing,
    hasOutdatedPackage,
    isLaraDumpsAlreadyInstalled,
    type InstallReason,
    type InstallStep,
    type ProjectInspection
} from './project-checks';
import { packageRequirement } from '../shared/install-command';

const isWindows = process.platform === 'win32';

let cachedShellPath: string | null = null;

const getLoginShellPath = (): string => {
    if (cachedShellPath !== null) return cachedShellPath;
    cachedShellPath = '';

    if (isWindows) return cachedShellPath;

    try {
        const shell = process.env.SHELL || (process.platform === 'linux' ? '/bin/bash' : '/bin/zsh');
        const out = execSync(`${shell} -ilc 'printf "__LD_PATH__%s__LD_PATH__" "$PATH"'`, {
            encoding: 'utf8',
            timeout: 5000,
            stdio: ['ignore', 'pipe', 'ignore']
        });
        const match = out.match(/__LD_PATH__([\s\S]*?)__LD_PATH__/);
        cachedShellPath = (match ? match[1] : '').trim();
    } catch (_e) {
        cachedShellPath = '';
    }

    return cachedShellPath;
};

const laragonPhpDir = (): string[] => {
    const root = 'C:\\laragon\\bin\\php';
    try {
        const dirs = fs
            .readdirSync(root)
            .filter((name) => name.startsWith('php'))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        return dirs.length ? [path.join(root, dirs[dirs.length - 1])] : [];
    } catch (_e) {
        return [];
    }
};

const getCommonShimDirs = (): string[] => {
    const home = os.homedir();
    if (isWindows)
        return [path.join(home, '.config', 'herd', 'bin'), ...laragonPhpDir()].filter((dir) => fs.existsSync(dir));
    return [
        path.join(home, '.proto', 'shims'),
        path.join(home, '.proto', 'bin'),
        path.join(home, '.asdf', 'shims'),
        path.join(home, '.local', 'share', 'mise', 'shims'),
        path.join(home, '.local', 'bin'),
        path.join(home, '.config', 'composer', 'vendor', 'bin'),
        path.join(home, '.config', 'herd-lite', 'bin'),
        path.join(home, 'Library', 'Application Support', 'Herd', 'bin'),
        '/home/linuxbrew/.linuxbrew/bin'
    ].filter((dir) => fs.existsSync(dir));
};

const CHANNELS = {
    COMPOSER_AUTO_INSTALL: 'composer-auto-install',
    PROJECT_DIRECTORY_SELECTED: 'project-directory-selected',
    PROJECT_SETUP_LOGS: 'project-setup-logs',
    PROJECT_INSTALL_PROGRESS: 'project-install-progress'
};

let notifyLock = false;

const notifyOnce = (title: string, body: string) => {
    if (notifyLock) return;
    notifyLock = true;
    new Notification({ title, body }).show();
    setTimeout(() => (notifyLock = false), 1000);
};

const buildPath = (): string => {
    const isDarwin = process.platform === 'darwin';
    const isLinux = process.platform === 'linux';
    const staticPaths = isDarwin
        ? '/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'
        : isLinux
          ? '/usr/local/bin:/usr/bin:/bin'
          : '';

    const segments = [
        getLoginShellPath(),
        getCommonShimDirs().join(path.delimiter),
        staticPaths,
        process.env.PATH ?? ''
    ]
        .filter(Boolean)
        .join(path.delimiter)
        .split(path.delimiter)
        .filter(Boolean);

    const seen = new Set<string>();
    return segments.filter((dir) => (seen.has(dir) ? false : (seen.add(dir), true))).join(path.delimiter);
};

const runCommand = (command: string, cwd: string): Promise<string> => {
    return new Promise((resolve, reject) => {
        const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));

        exec(command, { cwd, env: { ...env, PATH: buildPath() } }, (error, stdout, stderr) => {
            if (error) {
                console.error(stderr || error.message);
                reject(Object.assign(new Error(stderr || error.message), { code: error.code }));
                return;
            }
            console.log(stdout);
            resolve(stdout);
        });
    });
};

const isDdevRunning = async (projectPath: string): Promise<boolean> => {
    const ddevDir = path.join(projectPath, '.ddev');
    if (!fs.existsSync(ddevDir)) return false;
    try {
        await runCommand(`ddev --version`, projectPath);
        const desc = await runCommand(`ddev describe -j`, projectPath);
        const data = JSON.parse(desc);
        const raw = (data && data.raw) || undefined;
        const status: string | undefined = raw?.services?.web?.status;
        return status === 'running';
    } catch (_e) {
        return false;
    }
};

const getComposerCandidates = async (projectPath: string): Promise<string[]> => {
    const candidates: string[] = [];

    if (await isDdevRunning(projectPath)) {
        candidates.push('ddev composer');
    }

    const composerPhar = path.join(projectPath, 'composer.phar');
    if (fs.existsSync(composerPhar)) {
        candidates.push(`php "${composerPhar}"`);
    }

    if (isWindows) {
        candidates.push('composer.bat');
    } else {
        candidates.push('composer');
    }

    return candidates;
};

type Runner = 'ddev' | 'sail' | 'php' | 'binary';

const installLaraDumps = async (projectPath: string, logger: Logger): Promise<Runner> => {
    const artisanPath = path.join(projectPath, 'artisan');
    const errors: string[] = [];

    if (fs.existsSync(artisanPath)) {
        try {
            logger.info(`Checking if DDEV is running...`);
            if (await isDdevRunning(projectPath)) {
                logger.info(`DDEV is running. Retrying with DDEV...`);
                await runCommand(`ddev artisan ds:init "${projectPath}"`, projectPath);
                logger.info(`DDEV initialization successful.`);
                return 'ddev';
            }
        } catch (e) {
            const msg = (e as Error)?.message || String(e);
            console.warn(`DDEV failed. Retrying with Sail/PHP...`, msg);
            errors.push(`DDEV: ${msg}`);
            logger.warn(`DDEV failed. Retrying with Sail/PHP...`, msg);
        }

        const sailPath = path.join(projectPath, 'vendor', 'bin', isWindows ? 'sail.bat' : 'sail');
        logger.info(`Checking if Laravel Sail is present...`);
        if (fs.existsSync(sailPath)) {
            logger.info(`Laravel Sail found. Retrying with Sail...`);
            try {
                console.log(`Using Sail to run artisan commands.`, sailPath);
                logger.info(`Using Sail to run artisan commands...`);
                logger.info(`Executing: ${sailPath} artisan ds:init "${projectPath}"`);
                await runCommand(`${sailPath} artisan ds:init "${projectPath}"`, projectPath);
                return 'sail';
            } catch (e) {
                const msg = (e as Error)?.message || String(e);
                console.warn(`Sail failed. Retrying with PHP...`, msg);
                errors.push(`Sail: ${msg}`);
                logger.warn(`Sail failed. Retrying with PHP... Error: ${msg}`);
            }
        }

        try {
            console.log(`Using PHP to run artisan commands.`, artisanPath);
            logger.info(`Using PHP to run artisan commands: php artisan ds:init "${projectPath}"`);
            await runCommand(`php artisan ds:init "${projectPath}"`, projectPath);
            logger.info(`PHP initialization successful.`);
            return 'php';
        } catch (e) {
            const msg = (e as Error)?.message || String(e);
            console.warn(`PHP artisan failed. Retrying with LaraDumps binary...`, msg);
            errors.push(`PHP: ${msg}`);
            logger.warn(`PHP artisan failed. Retrying with LaraDumps binary... Error: ${msg}`);
        }
    }

    const bin = isWindows
        ? path.join(projectPath, 'vendor', 'bin', 'laradumps.bat')
        : path.join(projectPath, 'vendor', 'bin', 'laradumps');

    console.log(`Using binary commands.`, bin);
    logger.info(`Using LaraDumps binary: ${bin}`);

    if (!fs.existsSync(bin)) {
        logger.error(`LaraDumps binary not found. Please run "composer require".`);
        throw new Error('LaraDumps binary not found. Please run "composer require".');
    }

    try {
        logger.info(`Executing: ${bin} init`);
        await runCommand(`${bin} init`, projectPath);
        logger.info(`LaraDumps binary initialization successful.`);
        return 'binary';
    } catch (e) {
        const msg = (e as Error)?.message || String(e);
        errors.push(`Binary: ${msg}`);
        logger.error(`LaraDumps binary initialization failed. Details: ${errors.join(' | ')}`);
        logger.error(`PATH used: ${buildPath()}`);
        throw new Error(`Failed to initialize via Sail, PHP, and binary. Details: ${errors.join(' | ')}`);
    }
};

class InstallError extends Error {
    constructor(
        readonly step: InstallStep,
        readonly reason: InstallReason,
        readonly detail: string,
        message: string
    ) {
        super(message);
    }
}

type InstallProgress = (step: InstallStep, state: 'running' | 'done', command?: string) => void;

const requirePackage = async (projectPath: string, logger: Logger, onProgress: InstallProgress): Promise<boolean> => {
    if (isLaraDumpsAlreadyInstalled(projectPath) && !hasOutdatedPackage(projectPath)) {
        logger.info('LaraDumps is already installed in this project. Skipping composer require.');
        return false;
    }

    const errors: string[] = [];
    const failures: unknown[] = [];
    const candidates = await getComposerCandidates(projectPath);
    const kind = fs.existsSync(path.join(projectPath, 'artisan')) ? 'laravel' : 'php';
    const requireCmd = `require ${packageRequirement(kind, app.getVersion())} --dev -W --ignore-platform-reqs`;

    for (const cmd of candidates) {
        const command = `${cmd} ${requireCmd}`;
        logger.info(`Executing Composer require command: ${command}`);
        onProgress('package', 'running', command);

        try {
            await runCommand(command, projectPath);
            logger.info(`Composer require successful via: ${cmd}`);
            return true;
        } catch (e) {
            const msg = (e as Error)?.message || String(e);
            errors.push(`${cmd}: ${msg}`);
            failures.push(e);
            logger.warn(`Composer require failed with: ${cmd}\n${msg}`);
        }
    }

    const message = `Composer require failed via all strategies. Details: ${errors.join(' | ')}.
                Tip: Install Composer (https://getcomposer.org/) or ensure PHP can run a local composer.phar.`;
    logger.error(message);
    throw new InstallError(
        'package',
        failures.every(isCommandMissing) ? 'composer_missing' : 'failed',
        failureDetail(failures.find((failure) => !isCommandMissing(failure)) ?? failures[0]),
        message
    );
};

const runInstall = async (
    projectPath: string,
    logger: Logger,
    onProgress: InstallProgress
): Promise<{ runner: Runner; keptConfig: boolean }> => {
    onProgress('package', 'running');
    const installedNow = await requirePackage(projectPath, logger, onProgress);
    onProgress('package', 'done');

    onProgress('config', 'running');
    const configPath = path.join(projectPath, 'laradumps.yaml');
    const keepConfig = !installedNow && fs.existsSync(configPath);
    logger.info(
        keepConfig
            ? `Keeping the existing laradumps.yaml: ${configPath}`
            : fs.existsSync(configPath)
              ? `Moving existing laradumps.yaml aside until ds:init succeeds: ${configPath}`
              : `No existing laradumps.yaml found.`
    );
    logger.info(`Running ds:init command: artisan ds:init ${projectPath}`);

    let runner: Runner = 'php';
    const init = async () => {
        runner = await installLaraDumps(projectPath, logger);
    };
    try {
        await (keepConfig ? init() : withFileMovedAside(configPath, init));
    } catch (e) {
        throw new InstallError('config', 'failed', failureDetail(e), (e as Error)?.message || String(e));
    }

    onProgress('config', 'done');
    logger.info(`ds:init command completed successfully.`);
    return { runner, keptConfig: keepConfig };
};

const LEGACY_STEPS: Record<InstallStep, string> = { package: 'composer-require', config: 'ds-init' };

const composerAutoInstall = async (mainWindow: BrowserWindow, selectedDir: string): Promise<void> => {
    const logger = new Logger([
        new ConsoleLogDriver(),
        new IpcLogDriver(mainWindow, CHANNELS.PROJECT_SETUP_LOGS, { step: 'setup-logs' })
    ]);
    const report = (payload: Record<string, unknown>) =>
        mainWindow.webContents.send(CHANNELS.COMPOSER_AUTO_INSTALL, payload);

    try {
        report({ status: 'start', path: selectedDir });
        logger.info(`Installing LaraDumps: ${selectedDir}`);

        if (!inspectProject(selectedDir).valid) {
            report({
                error: 'composer.json not found in the selected directory. Please select a Composer project root.'
            });
            notifyOnce('LaraDumps', 'composer.json not found in the selected directory.');
            return;
        }

        await runInstall(selectedDir, logger, (step, state) => report({ step: LEGACY_STEPS[step], [state]: true }));

        report({
            step: 'finish',
            done: true,
            success: true,
            path: selectedDir,
            message: 'LaraDumps installed successfully.'
        });
        notifyOnce('LaraDumps', 'LaraDumps installed successfully.');

        mainWindow.webContents.send(CHANNELS.PROJECT_DIRECTORY_SELECTED, selectedDir);
    } catch (error) {
        console.log(error);
        const message = 'Failed to install LaraDumps. ' + (error as Error).message;
        report({ error: message });
        notifyOnce('LaraDumps', message);
        logger.error(`Failed to install LaraDumps: ${message}`);
    }
};

const pickedProjects = new Set<string>();

const pickProject = async (mainWindow: BrowserWindow): Promise<ProjectInspection | null> => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
    if (result.canceled || result.filePaths.length === 0) return null;

    const project = inspectProject(result.filePaths[0]);
    if (project.valid) pickedProjects.add(project.path);
    return project;
};

export type ProjectInstallResult =
    | { ok: true; runner: Runner; keptConfig: boolean }
    | { ok: false; step: InstallStep; reason: InstallReason; detail: string };

const installPickedProject = async (mainWindow: BrowserWindow, projectPath: string): Promise<ProjectInstallResult> => {
    if (!pickedProjects.has(projectPath)) {
        return { ok: false, step: 'package', reason: 'failed', detail: 'Choose the project folder again.' };
    }

    const report = (payload: Record<string, unknown>) => {
        if (!mainWindow.isDestroyed()) mainWindow.webContents.send(CHANNELS.PROJECT_INSTALL_PROGRESS, payload);
    };
    const logger = new Logger([
        new ConsoleLogDriver(),
        { log: (entry) => report({ log: `[${entry.level}] ${entry.message}` }) }
    ]);

    try {
        const installed = await runInstall(projectPath, logger, (step, state, command) =>
            report({ step, state, command })
        );
        return { ok: true, ...installed };
    } catch (e) {
        if (e instanceof InstallError) return { ok: false, step: e.step, reason: e.reason, detail: e.detail };
        return { ok: false, step: 'package', reason: 'failed', detail: failureDetail(e) };
    }
};

const sendTestDump = async (projectPath: string): Promise<boolean> => {
    if (!pickedProjects.has(projectPath)) return false;
    try {
        await runArtisan(projectPath, 'ds:init --no-interaction');
        return true;
    } catch {
        return false;
    }
};

const selectProjectDirectory = async (
    mainWindow: BrowserWindow,
    _event: IpcMainEvent,
    _args?: unknown
): Promise<void> => {
    try {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ['openDirectory']
        });

        if (result.canceled || result.filePaths.length === 0) {
            mainWindow.webContents.send(CHANNELS.COMPOSER_AUTO_INSTALL, {
                error: 'Operation cancelled by user.'
            });
            notifyOnce('LaraDumps', 'Operation cancelled by user.');
            return;
        }

        const selectedDir = result.filePaths[0];

        await composerAutoInstall(mainWindow, selectedDir);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error(err);
        mainWindow.webContents.send(CHANNELS.COMPOSER_AUTO_INSTALL, { error: errorMessage });
        notifyOnce('LaraDumps', errorMessage);
    }
};

const runArtisan = async (projectPath: string, args: string): Promise<string> => {
    const artisanPath = path.join(projectPath, 'artisan');
    if (!fs.existsSync(artisanPath)) {
        throw new Error('artisan not found');
    }

    if (await isDdevRunning(projectPath)) {
        return runCommand(`ddev artisan ${args}`, projectPath);
    }

    const sailPath = path.join(projectPath, 'vendor', 'bin', isWindows ? 'sail.bat' : 'sail');
    if (fs.existsSync(sailPath)) {
        try {
            return await runCommand(`${sailPath} artisan ${args}`, projectPath);
        } catch (e) {
            console.warn('Sail failed. Retrying with PHP...', (e as Error)?.message);
        }
    }

    return runCommand(`php artisan ${args}`, projectPath);
};

const listLensPlugins = async (projectPath: string): Promise<unknown[]> => {
    if (!projectPath || !fs.existsSync(projectPath)) return [];

    try {
        const output = await runArtisan(projectPath, 'lens:install --list --json --no-interaction');
        const parsed = JSON.parse(output);
        return Array.isArray(parsed?.plugins) ? parsed.plugins : [];
    } catch {
        return [];
    }
};

const applyLensPlugins = async (projectPath: string, plugins: string[]): Promise<boolean> => {
    if (!projectPath || !fs.existsSync(projectPath)) return false;

    const clean = plugins.map((id) => String(id).trim().toLowerCase()).filter((id) => /^[a-z0-9_-]+$/.test(id));

    try {
        await runArtisan(projectPath, `lens:install --plugins=${clean.join(',')} --no-interaction`);
        return true;
    } catch {
        return false;
    }
};

export {
    selectProjectDirectory,
    composerAutoInstall,
    pickProject,
    installPickedProject,
    sendTestDump,
    listLensPlugins,
    applyLensPlugins
};
