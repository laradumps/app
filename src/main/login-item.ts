import { execFile } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

export const loginItemCommand = (platform: string, enabled: boolean, execPath: string): [string, string[]] => {
    if (platform === 'win32') {
        const name = path.win32.basename(execPath, '.exe');
        return [
            path.win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'),
            enabled
                ? ['ADD', RUN_KEY, '/v', name, '/t', 'REG_SZ', '/d', `"${execPath}"`, '/f']
                : ['DELETE', RUN_KEY, '/v', name, '/f']
        ];
    }

    const bundle = execPath.replace(/\.app\/Contents\/MacOS\/[^/]*$/, '.app');
    const action = enabled
        ? 'make login item at end with properties {path:item 1 of argv, hidden:false, name:item 2 of argv}'
        : 'delete login item (item 2 of argv)';
    return [
        '/usr/bin/osascript',
        [
            '-e',
            'on run argv',
            '-e',
            `tell application "System Events" to ${action}`,
            '-e',
            'end run',
            bundle,
            path.posix.basename(bundle, '.app')
        ]
    ];
};

export const autostartEntry = (name: string, execPath: string): string =>
    `[Desktop Entry]\nType=Application\nVersion=1.0\nName=${name}\nExec="${execPath}"\nStartupNotify=false\nTerminal=false\n`;

export const setLoginItem = async (enabled: boolean): Promise<void> => {
    if (process.platform !== 'linux') {
        const [command, args] = loginItemCommand(process.platform, enabled, process.execPath);
        await promisify(execFile)(command, args, { windowsHide: true });
        return;
    }

    const name = path.basename(process.execPath);
    const file = path.join(homedir(), '.config', 'autostart', `${name}.desktop`);
    if (!enabled) return rm(file, { force: true });
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, autostartEntry(name, process.env.APPIMAGE ?? process.execPath));
};
