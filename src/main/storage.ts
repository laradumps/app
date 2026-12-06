import { ipcMain, IpcMainEvent, Notification, BrowserWindow, dialog, type WebContents } from 'electron';
import path from 'path';
import Store from 'electron-store';
import * as yaml from 'js-yaml';
import fs from 'fs';
import { isOn, mergeSection, migrateYaml, needsMigration, withAppObservers } from '../shared/laradumps-yaml';
import { RETIRED_OBSERVERS } from '../shared/dumpTypes';
import { composerAutoInstall } from './project-setup';
import { findYamlBackups, restoreYamlBackups } from './config-backup';

/**
 * The project's laradumps.yaml. A v1 file or one with retired app observers is rewritten on first read,
 * keeping the old one as laradumps.yaml.bak (laradumps-core does the same on its first dump).
 */
export const readProjectYaml = (projectPath: string): Record<string, any> => {
    const file = path.join(projectPath, 'laradumps.yaml');
    const data = (yaml.load(fs.readFileSync(file, 'utf8')) || {}) as Record<string, any>;
    if (!needsMigration(data)) {
        const filled = withAppObservers(data);
        if (filled !== data) fs.writeFileSync(file, yaml.dump(filled));
        return filled;
    }

    const migrated = withAppObservers(migrateYaml(data));
    fs.copyFileSync(file, `${file}.bak`);
    // The backup carries app.token: keep it out of git like laradumps.yaml.
    const gitignore = path.join(projectPath, '.gitignore');
    if (fs.existsSync(gitignore)) {
        const content = fs.readFileSync(gitignore, 'utf8');
        if (!content.includes('laradumps.yaml.bak')) {
            fs.appendFileSync(gitignore, `${content === '' || content.endsWith('\n') ? '' : '\n'}laradumps.yaml.bak\n`);
        }
    }
    fs.writeFileSync(file, yaml.dump(migrated));
    return migrated;
};

const hasProjectYaml = (projectPath: string): boolean =>
    Boolean(projectPath && fs.existsSync(path.join(projectPath, 'laradumps.yaml')));

const writeProjectYaml = (projectPath: string, data: Record<string, any>) =>
    fs.writeFileSync(path.join(projectPath, 'laradumps.yaml'), yaml.dump(data));

export interface Environment {
    id: number;
    value: string;
    selected: boolean;
}

const store = new Store();

// Centralized IPC channels for consistency across main process
const CHANNELS = {
    STORAGE_GET: 'storage.get',
    STORAGE_GET_REPLY: 'storage.get.reply',
    STORAGE_CHECK: 'storage.check',
    STORAGE_GET_ENVIRONMENTS: 'storage.get-environments',
    STORAGE_GET_ENVIRONMENTS_REPLY: 'storage.get-environments.reply',
    STORAGE_REMOVE: 'storage.remove',
    STORAGE_UPDATE: 'storage.update',
    STORAGE_UPDATE_REPLY: 'storage.update.reply',
    STORAGE_GET_YAML: 'storage.get-yaml',
    STORAGE_GET_YAML_REPLY: 'storage.get-yaml.reply',
    STORAGE_UPDATE_SECTION: 'storage.update-section',
    STORAGE_UPDATE_SECTION_REPLY: 'storage.update-section.reply',
    STORAGE_SET_ENVIRONMENTS_ORDER: 'storage.set-environments-order',
    STORAGE_SET_PROJECTS_ORDER: 'storage.set-projects-order',
    STORAGE_GET_PROJECTS_ORDER: 'storage.get-projects-order',
    STORAGE_GET_APP_URL: 'storage.get-app-url',
    STORAGE_GET_APP_URL_REPLY: 'storage.get-app-url.reply',

    APP_SETTING_PROJECT_ADDED: 'app-setting:project-added',
    STORAGE_SET_ACTIVE_REPLY: 'storage.set-active.reply',
    STORAGE_VALIDATE_PROJECT: 'storage.validate-project',
    STORAGE_YAML_BACKUPS_COUNT: 'storage.yaml-backups-count',
    STORAGE_RESTORE_YAML_BACKUPS: 'storage.restore-yaml-backups'
} as const;

export const init = async () => {
    ipcMain.on(CHANNELS.STORAGE_GET, getEnvironments);
    ipcMain.on(CHANNELS.STORAGE_CHECK, checkEnvironment);
    ipcMain.on(CHANNELS.STORAGE_GET_ENVIRONMENTS, getEnvironmentFileContents);
    ipcMain.on(CHANNELS.STORAGE_REMOVE, removeEnvironment);
    ipcMain.on(CHANNELS.STORAGE_UPDATE, updateEnvironment);
    ipcMain.on(CHANNELS.STORAGE_GET_YAML, getFullYaml);
    ipcMain.on(CHANNELS.STORAGE_UPDATE_SECTION, updateYamlSection);
    ipcMain.on(CHANNELS.STORAGE_SET_ENVIRONMENTS_ORDER, setEnvironmentsOrder);
    ipcMain.on(CHANNELS.STORAGE_SET_PROJECTS_ORDER, setProjectsOrder);
    ipcMain.on(CHANNELS.STORAGE_GET_PROJECTS_ORDER, getProjectsOrder);
    ipcMain.on(CHANNELS.STORAGE_GET_APP_URL, getAppUrl);
    ipcMain.handle(CHANNELS.STORAGE_VALIDATE_PROJECT, validateProject);
    ipcMain.handle(CHANNELS.STORAGE_YAML_BACKUPS_COUNT, () => {
        const environments = store.get('environments', {}) as Record<string, string>;
        return { count: findYamlBackups(Object.values(environments)).length };
    });
    ipcMain.handle(CHANNELS.STORAGE_RESTORE_YAML_BACKUPS, () => {
        const environments = store.get('environments', {}) as Record<string, string>;
        return { restored: restoreYamlBackups(Object.values(environments)) };
    });
};

const getEnvironments = (event: IpcMainEvent) => {
    try {
        const environments = store.get('environments', {});
        event.reply(CHANNELS.STORAGE_GET_REPLY, environments);
    } catch (error) {
        console.error('Error getting storage:', error);
    }
};

const checkEnvironment = (event: IpcMainEvent, payload: { applicationPath: string }) => {
    const store = new Store();
    let applicationPath = payload.applicationPath;

    if (!applicationPath) {
        new Notification({
            title: 'LaraDumps Info',
            body: 'The file: "laradumps.yaml" is not found in the project root'
        }).show();
        return;
    }

    if (applicationPath.endsWith('/')) {
        applicationPath = applicationPath.slice(0, -1);
    }

    const project = path.basename(applicationPath);

    try {
        const environments = store.get('environments', {});
        if (!environments[project]) {
            environments[project] = applicationPath;
            store.set('environments', environments);
            event.reply(CHANNELS.APP_SETTING_PROJECT_ADDED, {
                project,
                path: applicationPath
            });
        } else if (
            environments[project] !== applicationPath &&
            fs.existsSync(path.join(applicationPath, 'laradumps.yaml'))
        ) {
            const previous = environments[project];
            environments[project] = applicationPath;
            store.set('environments', environments);
            new Notification({
                title: 'LaraDumps',
                body: `${project} moved from ${previous} to ${applicationPath}.`
            }).show();
        }

        setTimeout(
            () =>
                event.reply(CHANNELS.STORAGE_SET_ACTIVE_REPLY, {
                    project,
                    path: applicationPath
                }),
            200
        );
    } catch (error) {
        console.error('Error updating environments in storage:', error);
    }
};

const getEnvironmentFileContents = (event: IpcMainEvent, projectPath: string) => {
    if (!hasProjectYaml(projectPath)) {
        event.reply(CHANNELS.STORAGE_GET_ENVIRONMENTS_REPLY, []);
        return;
    }

    try {
        const readFile = readProjectYaml(projectPath);

        let observers = Object.entries({ ...readFile.app?.observers })
            .filter(([key]) => !RETIRED_OBSERVERS.includes(key))
            .map(([key, val]) => {
                return {
                    id: 0,
                    value: key,
                    name: key.replace(/_/g, ' '),
                    selected: isOn(val)
                } as Environment;
            });

        // Apply persisted order
        try {
            let normalizedPath = projectPath;
            if (normalizedPath.endsWith('/')) normalizedPath = normalizedPath.slice(0, -1);
            const project = path.basename(normalizedPath);
            const orderKey = `env_order.${project}`;
            const savedOrder = store.get(orderKey, [] as any) as string[];
            if (Array.isArray(savedOrder) && savedOrder.length) {
                const indexMap = new Map<string, number>();
                savedOrder.forEach((val, idx) => indexMap.set(val, idx));
                observers.sort((a, b) => {
                    const ai = indexMap.has(a.value) ? (indexMap.get(a.value) as number) : Number.MAX_SAFE_INTEGER;
                    const bi = indexMap.has(b.value) ? (indexMap.get(b.value) as number) : Number.MAX_SAFE_INTEGER;
                    return ai - bi;
                });
            }
        } catch (e) {
            console.error('Error applying saved env order:', e);
        }

        // Reassign incremental ids after ordering
        observers = observers.map((obs, idx) => ({ ...obs, id: idx }));

        event.reply(CHANNELS.STORAGE_GET_ENVIRONMENTS_REPLY, observers);
    } catch (e) {
        console.error(e);
        event.reply(CHANNELS.STORAGE_GET_ENVIRONMENTS_REPLY, []);
    }
};

const notifyProjectsChanged = (sender?: WebContents) => {
    const environments = store.get('environments', {});
    const allOrder = (store.get('proj_order.all', [] as any) as any[]) || [];
    const targets = sender ? [sender] : BrowserWindow.getAllWindows().map((w) => w.webContents);
    for (const target of targets) {
        if (target.isDestroyed()) continue;
        target.send(CHANNELS.STORAGE_GET_REPLY, environments);
        target.send(CHANNELS.STORAGE_GET_PROJECTS_ORDER, allOrder);
    }
};

const deleteProjectFromStore = (project: string, sender?: WebContents) => {
    const environments = store.get('environments', {}) as Record<string, string>;
    if (!environments || !environments[project]) return false;

    delete environments[project];
    store.set('environments', environments);

    const allOrder = store.get('proj_order.all', [] as any) as any[];
    const newAllOrder = Array.isArray(allOrder) ? allOrder.filter((n) => n !== project) : [];
    store.set('proj_order.all', newAllOrder);

    notifyProjectsChanged(sender);
    return true;
};

const relocateProjectInStore = (oldProject: string, newDir: string, sender?: WebContents) => {
    const normalized = newDir.replace(/\/+$/, '');
    const newKey = path.basename(normalized);
    const environments = (store.get('environments', {}) as Record<string, string>) ?? {};
    if (oldProject !== newKey) delete environments[oldProject];
    environments[newKey] = normalized;
    store.set('environments', environments);

    const allOrder = store.get('proj_order.all', [] as any) as any[];
    if (Array.isArray(allOrder) && oldProject !== newKey) {
        const replaced = allOrder.map((n) => (n === oldProject ? newKey : n));
        store.set('proj_order.all', [...new Set(replaced)]);
    }

    notifyProjectsChanged(sender);
    return { project: newKey, path: normalized };
};

const promptInFlight = new Map<string, Promise<any>>();
const dismissedMissing = new Set<string>();

const pickFolderForMissingProject = async (
    win: BrowserWindow | undefined,
    project: string,
    defaultPath: string,
    sender: WebContents
): Promise<{ status: string; project?: { project: string; path: string } }> => {
    while (true) {
        const dialogOpts = {
            title: `Select folder for ${project}`,
            defaultPath,
            properties: ['openDirectory'] as 'openDirectory'[]
        };
        const picked = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts);
        if (picked.canceled || picked.filePaths.length === 0) {
            return { status: 'cancelled' };
        }

        const newDir = picked.filePaths[0].replace(/\/+$/, '');
        if (hasProjectYaml(newDir)) {
            dismissedMissing.delete(newDir);
            const updated = relocateProjectInStore(project, newDir, sender);
            return { status: 'relocated', project: updated };
        }

        const setupOpts = {
            type: 'question' as const,
            title: 'Initialize LaraDumps',
            message: 'laradumps.yaml was not found in the selected folder.',
            detail: `${newDir}\n\nWould you like to select another folder or initialize LaraDumps here?`,
            buttons: ['Select Another Folder…', 'Initialize Here', 'Cancel'],
            defaultId: 0,
            cancelId: 2
        };
        const setupChoice = win ? await dialog.showMessageBox(win, setupOpts) : await dialog.showMessageBox(setupOpts);

        if (setupChoice.response === 0) {
            defaultPath = newDir;
            continue;
        }
        if (setupChoice.response === 1) {
            if (win) await composerAutoInstall(win, newDir);
            return hasProjectYaml(newDir)
                ? { status: 'relocated', project: relocateProjectInStore(project, newDir, sender) }
                : { status: 'cancelled' };
        }
        return { status: 'cancelled' };
    }
};

const validateProject = (
    event: Electron.IpcMainInvokeEvent,
    payload: { project?: string; path?: string; force?: boolean }
) => {
    const projectPath = (payload?.path || '').replace(/\/+$/, '');
    const projectName = payload?.project || path.basename(projectPath);

    if (!projectPath || hasProjectYaml(projectPath)) {
        return Promise.resolve({ status: 'valid', project: { project: projectName, path: projectPath } });
    }

    if (!payload?.force && dismissedMissing.has(projectPath)) {
        return Promise.resolve({ status: 'cancelled' });
    }

    const existing = promptInFlight.get(projectPath);
    if (existing) return existing;

    const task = (async () => {
        const win = BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getAllWindows()[0];
        const parentDir = path.dirname(projectPath);
        const defaultPath = fs.existsSync(parentDir) ? parentDir : undefined;

        const msgOpts = {
            type: 'warning' as const,
            title: 'Project folder not found',
            message: `Cannot find laradumps.yaml for "${projectName}"`,
            detail: `The saved path no longer exists or is missing laradumps.yaml:\n${projectPath}\n\nSelect a new folder to update this project.`,
            buttons: ['Select New Folder…', 'Remove Project', 'Cancel'],
            defaultId: 0,
            cancelId: 2
        };
        const choice = win ? await dialog.showMessageBox(win, msgOpts) : await dialog.showMessageBox(msgOpts);

        if (choice.response === 0) {
            const res = await pickFolderForMissingProject(win, projectName, defaultPath ?? '', event.sender);
            if (res.status === 'relocated') dismissedMissing.delete(projectPath);
            return res;
        }
        if (choice.response === 1) {
            dismissedMissing.delete(projectPath);
            deleteProjectFromStore(projectName, event.sender);
            return { status: 'removed' };
        }

        dismissedMissing.add(projectPath);
        return { status: 'cancelled' };
    })().finally(() => {
        promptInFlight.delete(projectPath);
    });

    promptInFlight.set(projectPath, task);
    return task;
};

const removeEnvironment = (event: IpcMainEvent, projectPath: string) => {
    let applicationPath = projectPath;

    if (applicationPath.endsWith('/')) {
        applicationPath = applicationPath.slice(0, -1);
    }

    const project = path.basename(applicationPath);

    try {
        if (!deleteProjectFromStore(project, event.sender)) {
            console.error(`Project "${project}" not found in environments.`);
        }
    } catch (error) {
        console.error('Error updating storage:', error);
    }
};

const updateEnvironment = (
    _event: IpcMainEvent,
    payload: { selected: Array<{ value: string; selected: boolean }>; path: string }
) => {
    const { selected: selectedEnvs, path: projectPath } = payload;

    try {
        const data = readProjectYaml(projectPath);
        mergeSection(
            data,
            'app.observers',
            Object.fromEntries(selectedEnvs.map((item) => [item.value, item.selected]))
        );
        writeProjectYaml(projectPath, data);
        console.log('laradumps.yaml has been updated successfully.');

        _event.reply(CHANNELS.STORAGE_UPDATE_REPLY);
    } catch (err) {
        console.error(err);
    }
};

const getFullYaml = (event: IpcMainEvent, projectPath: string) => {
    if (!hasProjectYaml(projectPath)) {
        event.reply(CHANNELS.STORAGE_GET_YAML_REPLY, {});
        return;
    }
    try {
        event.reply(CHANNELS.STORAGE_GET_YAML_REPLY, readProjectYaml(projectPath));
    } catch (err) {
        console.error(err);
        event.reply(CHANNELS.STORAGE_GET_YAML_REPLY, {});
    }
};

const updateYamlSection = (
    event: IpcMainEvent,
    payload: { path: string; section: string; values: Record<string, any> }
) => {
    // `section` is a dotted path: 'app.observers', 'app.observers.logs', 'ui'...
    const { path: projectPath, section, values } = payload;

    try {
        const data = readProjectYaml(projectPath);
        const merged = mergeSection(data, section, values);
        writeProjectYaml(projectPath, data);
        event.reply(CHANNELS.STORAGE_UPDATE_SECTION_REPLY, { section, values: merged, data });
    } catch (err) {
        console.error('Error updating section:', err);
        event.reply(CHANNELS.STORAGE_UPDATE_SECTION_REPLY, { section, values: null, error: String(err) });
    }
};

const setEnvironmentsOrder = (_event: IpcMainEvent, payload: { path: string; order: string[] }) => {
    try {
        let normalizedPath = payload.path || '';
        if (normalizedPath.endsWith('/')) normalizedPath = normalizedPath.slice(0, -1);
        const project = path.basename(normalizedPath);
        const orderKey = `env_order.${project}`;
        const arr = Array.isArray(payload.order) ? payload.order : [];
        store.set(orderKey, arr);
    } catch (err) {
        console.error('Error setting environments order:', err);
    }
};

const setProjectsOrder = (_event: IpcMainEvent, payload: string[]) => {
    try {
        const arr = Array.isArray(payload) ? payload : [];
        store.set('proj_order.all', arr);
    } catch (err) {
        console.error('Error setting projects order:', err);
    }
};

const getProjectsOrder = (event: IpcMainEvent) => {
    try {
        const all = store.get('proj_order.all', [] as any) as any;
        event.reply(CHANNELS.STORAGE_GET_PROJECTS_ORDER, Array.isArray(all) ? all : []);
    } catch (err) {
        console.error('Error getting projects order:', err);
        event.reply(CHANNELS.STORAGE_GET_PROJECTS_ORDER, []);
    }
};

const getAppUrl = (event: IpcMainEvent, projectPath: string) => {
    try {
        const envFile = path.join(projectPath, '.env');
        const content = fs.readFileSync(envFile, 'utf8');
        const match = content.match(/^APP_URL\s*=\s*(.*)$/m);
        const appUrl = match ? match[1].trim().replace(/^["']|["']$/g, '') : null;
        event.reply(CHANNELS.STORAGE_GET_APP_URL_REPLY, appUrl);
    } catch (e) {
        event.reply(CHANNELS.STORAGE_GET_APP_URL_REPLY, null);
    }
};
