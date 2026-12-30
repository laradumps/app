import chokidar, { type FSWatcher } from 'chokidar';
import fs from 'fs';
import path from 'path';
import { BrowserWindow } from 'electron';
import { Breakpoint } from '../shared/types/xdebug';
import { parseBreakpoints } from './phpstorm-breakpoints';

let breakpoints: Breakpoint[] = [];
let watcher: FSWatcher | null = null;

async function readPhpStormBreakpoints(projectPath: string, workspacePath: string): Promise<Breakpoint[]> {
    try {
        return parseBreakpoints(await fs.promises.readFile(workspacePath, 'utf8'), projectPath);
    } catch {
        return [];
    }
}

async function readBreakpointsFromAllSources(
    mainWindow: BrowserWindow,
    projectPath: string,
    workspacePath: string
): Promise<void> {
    breakpoints = await readPhpStormBreakpoints(projectPath, workspacePath);

    mainWindow.webContents.send('xdebug-breakpoints', breakpoints);
}

export const watcherPath = async (mainWindow: BrowserWindow, projectPath: string) => {
    await watcher?.close();
    watcher = null;

    if (!projectPath) {
        breakpoints = [];
        mainWindow.webContents.send('xdebug-breakpoints', breakpoints);
        return;
    }

    const workspacePath = path.join(projectPath, '.idea', 'workspace.xml');
    await readBreakpointsFromAllSources(mainWindow, projectPath, workspacePath);

    watcher = chokidar.watch(workspacePath).on('change', () => {
        readBreakpointsFromAllSources(mainWindow, projectPath, workspacePath);
    });
};

export const getBreakpoints = () => breakpoints;
