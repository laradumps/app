import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { XdebugCommandResult, XdebugEnvironmentInfo, XdebugRuntime } from './types.ts';

const execFileAsync = promisify(execFile);

const pathOf = (base: string): typeof path.posix => (/^[A-Za-z]:[\\/]|\\/.test(base) ? path.win32 : path.posix);

export const joinOn = (base: string, ...parts: string[]): string => pathOf(base).join(base, ...parts);

export const baseName = (file: string): string => pathOf(file).basename(file);

export function buildExecEnv(): NodeJS.ProcessEnv {
    const uid = typeof process.getuid === 'function' ? String(process.getuid()) : undefined;
    const gid = typeof process.getgid === 'function' ? String(process.getgid()) : undefined;
    const extraPaths =
        process.platform === 'win32'
            ? [path.join(os.homedir(), '.config', 'herd', 'bin')]
            : [
                  '/opt/homebrew/bin',
                  '/usr/local/bin',
                  '/usr/bin',
                  '/bin',
                  path.join(os.homedir(), 'Library/Application Support/Herd/bin')
              ];
    return {
        ...process.env,
        ...(uid && !process.env.WWWUSER ? { WWWUSER: uid } : {}),
        ...(gid && !process.env.WWWGROUP ? { WWWGROUP: gid } : {}),
        PATH: [process.env.PATH, ...extraPaths].filter(Boolean).join(path.delimiter)
    };
}

export async function runCmd(
    bin: string,
    args: string[],
    opts: { cwd?: string; timeout?: number } = {}
): Promise<XdebugCommandResult> {
    try {
        const useShell = process.platform === 'win32' && /\.(bat|cmd)$/i.test(bin);
        const { stdout, stderr } = await execFileAsync(bin, args, {
            cwd: opts.cwd,
            timeout: opts.timeout ?? 25_000,
            maxBuffer: 4 * 1024 * 1024,
            shell: useShell,
            env: buildExecEnv()
        });
        return { ok: true, stdout: String(stdout), stderr: String(stderr) };
    } catch (err: any) {
        return {
            ok: false,
            stdout: String(err?.stdout ?? ''),
            stderr: String(err?.stderr ?? err?.message ?? 'Command failed')
        };
    }
}

export function createDefaultRuntime(overrides?: Partial<XdebugRuntime>): XdebugRuntime {
    return {
        platform: overrides?.platform ?? process.platform,
        arch: overrides?.arch ?? process.arch,
        homedir: overrides?.homedir ?? os.homedir,
        existsSync: overrides?.existsSync ?? fs.existsSync,
        readFileSync: overrides?.readFileSync ?? ((p, enc) => fs.readFileSync(p, enc)),
        writeFileSync: overrides?.writeFileSync ?? ((p, data, enc) => fs.writeFileSync(p, data, enc)),
        readdirSync: overrides?.readdirSync ?? ((p) => fs.readdirSync(p)),
        runCmd: overrides?.runCmd ?? runCmd,
        sleep: overrides?.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    };
}

export async function execPhpInEnv(
    env: Pick<XdebugEnvironmentInfo, 'kind' | 'phpBin' | 'dockerService' | 'wslDistro' | 'projectPath'>,
    phpArgs: string[],
    timeout = 15_000,
    run: XdebugRuntime['runCmd'] = runCmd
) {
    if (env.kind === 'docker' && env.dockerService) {
        return run('docker', ['compose', 'exec', '-T', env.dockerService, 'php', ...phpArgs], {
            cwd: env.projectPath || undefined,
            timeout
        });
    }
    if (env.kind === 'wsl' && env.wslDistro) {
        return run('wsl', ['-d', env.wslDistro, '--', 'php', ...phpArgs], { timeout });
    }
    return run(env.phpBin || 'php', phpArgs, { cwd: env.projectPath || undefined, timeout });
}

export async function waitForDockerPhp(
    projectPath: string,
    service: string,
    maxWaitMs = 15_000,
    rt: Pick<XdebugRuntime, 'runCmd' | 'sleep'> = createDefaultRuntime()
): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
        const res = await rt.runCmd('docker', ['compose', 'exec', '-T', service, 'php', '-v'], {
            cwd: projectPath || undefined,
            timeout: 3000
        });
        if (res.ok) return true;
        await rt.sleep(800);
    }
    return false;
}
