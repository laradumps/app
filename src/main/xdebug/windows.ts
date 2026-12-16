import fs from 'fs';
import os from 'os';
import path from 'path';
import type { XdebugEnvironmentInfo, XdebugRuntime } from './types.ts';

export function normalizeWslDistro(projectPath: string, wslConfig?: string): string | null {
    if (wslConfig?.trim()) {
        const cleaned = wslConfig
            .trim()
            .replace(/^wsl\+/i, '')
            .replace(/[\\/]+$/, '');
        if (cleaned) return cleaned;
    }
    const match = /^\\\\wsl(?:\$|\.localhost)\\([^\\]+)/i.exec(projectPath || '');
    return match ? match[1] : null;
}

export function detectWslDistro(projectPath: string, wslConfig: string | undefined, platform: NodeJS.Platform): string | null {
    if (platform !== 'win32') return null;
    return normalizeWslDistro(projectPath, wslConfig);
}

export function findWindowsXdebugDll(
    phpBinaryPath: string | null | undefined,
    majorMinor: string,
    homeDir = os.homedir(),
    rt: Pick<XdebugRuntime, 'existsSync' | 'readdirSync'> = fs
): string | null {
    const compactVer = majorMinor.replace('.', '');
    const candidateDirs: string[] = [];
    if (phpBinaryPath) {
        const phpDir = path.dirname(phpBinaryPath);
        candidateDirs.push(path.join(phpDir, 'ext'), phpDir);
    }
    const herdBase = path.join(homeDir, '.config', 'herd', 'bin');
    candidateDirs.push(
        path.join(herdBase, 'xdebug'),
        path.join(herdBase, `php${compactVer}`, 'ext'),
        path.join(herdBase, `php-${majorMinor}`, 'ext')
    );

    for (const dir of candidateDirs) {
        if (!dir || !rt.existsSync(dir)) continue;
        try {
            const files = rt.readdirSync(dir);
            const exact = files.find(
                (f) =>
                    /^php_xdebug.*\.dll$/i.test(f) &&
                    (!compactVer || f.includes(majorMinor) || f.includes(compactVer) || /^php_xdebug\.dll$/i.test(f))
            );
            const anyDll = exact || files.find((f) => /xdebug.*\.dll$/i.test(f));
            if (anyDll) return path.join(dir, anyDll);
        } catch {}
    }
    return null;
}

export async function detectWindowsHerdPhp(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'existsSync' | 'runCmd'>
): Promise<string | null> {
    const herdBin = path.join(rt.homedir(), '.config', 'herd', 'bin');
    const herdCli = path.join(herdBin, 'herd.bat');
    if (rt.existsSync(herdCli)) {
        const which = await rt.runCmd(herdCli, ['which-php'], { cwd: projectPath || undefined, timeout: 4000 });
        if (which.ok && which.stdout.trim() && rt.existsSync(which.stdout.trim())) {
            return which.stdout.trim();
        }
    }
    const herdPhpExe = path.join(herdBin, 'php.exe');
    if (rt.existsSync(herdPhpExe)) return herdPhpExe;
    const herdPhpBat = path.join(herdBin, 'php.bat');
    return rt.existsSync(herdPhpBat) ? herdPhpBat : null;
}

export async function resolveWslGatewayHost(
    wslDistro: string,
    rt: Pick<XdebugRuntime, 'runCmd'>
): Promise<string | null> {
    const gw = await rt.runCmd(
        'wsl',
        ['-d', wslDistro, '--', 'sh', '-lc', "ip route show default 2>/dev/null | awk '{print $3; exit}'"],
        { timeout: 4000 }
    );
    const ip = gw.stdout.trim();
    return gw.ok && /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip : null;
}

export async function installWslXdebug(
    wslDistro: string,
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const cmd = `apt-get update && (apt-get install -y php${majorMinor}-xdebug || apt-get install -y php-xdebug) || pecl install xdebug`;
    const res = await rt.runCmd('wsl', ['-d', wslDistro, '-u', 'root', '--', 'sh', '-lc', cmd], {
        timeout: 150_000
    });
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return { ok: false, error: `Could not install Xdebug automatically in WSL (${wslDistro}).` };
    }
    return { ok: true, detail: `Installed in WSL (${wslDistro})` };
}

export function installWindowsXdebug(
    info: Pick<XdebugEnvironmentInfo, 'phpBinaryPath' | 'phpVersion'>,
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'existsSync' | 'readdirSync'>
): { ok: true; extensionPath: string; detail: string } | { ok: false; error: string } {
    const dllPath = findWindowsXdebugDll(info.phpBinaryPath, majorMinor, rt.homedir(), rt);
    if (dllPath) {
        return {
            ok: true,
            extensionPath: dllPath,
            detail: `Found Xdebug DLL (${path.basename(dllPath)})`
        };
    }
    return {
        ok: false,
        error: `No php_xdebug.dll found in PHP/Herd ext folder for PHP ${info.phpVersion}. Use "Copy to AI" for the exact TS/NTS DLL download & php.ini steps.`
    };
}

export async function configureWslIni(
    info: Pick<XdebugEnvironmentInfo, 'wslDistro' | 'scanDir' | 'fpmScanDir' | 'loadedIni'>,
    iniBlock: string,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const targets: string[] = [];
    if (info.scanDir) targets.push(`${info.scanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
    if (info.fpmScanDir) targets.push(`${info.fpmScanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
    if (!targets.length && info.loadedIni) targets.push(info.loadedIni);
    if (!targets.length) {
        return { ok: false, error: 'Could not determine php.ini path in WSL.' };
    }
    const b64 = Buffer.from(iniBlock, 'utf8').toString('base64');
    const writeCmd = targets
        .map((t) => `mkdir -p "$(dirname "${t}")" && echo "${b64}" | base64 -d > "${t}"`)
        .join(' && ');
    const res = await rt.runCmd('wsl', ['-d', info.wslDistro!, '-u', 'root', '--', 'sh', '-lc', writeCmd], {
        timeout: 15_000
    });
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return { ok: false, error: `Failed writing ${targets.join(', ')} in WSL.` };
    }
    return { ok: true, detail: `Wrote ${targets.join(', ')}` };
}

export async function restartWindowsHerd(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'existsSync' | 'runCmd'>,
    logs: string[]
): Promise<{ status: 'done' | 'skipped'; detail: string }> {
    const herdCli = path.join(rt.homedir(), '.config', 'herd', 'bin', 'herd.bat');
    if (!rt.existsSync(herdCli)) {
        return { status: 'skipped', detail: 'No restart required' };
    }
    const res = await rt.runCmd(herdCli, ['restart'], { cwd: projectPath || undefined, timeout: 25_000 });
    logs.push(res.stdout, res.stderr);
    return {
        status: res.ok ? 'done' : 'skipped',
        detail: res.ok ? 'Herd services restarted' : 'Herd restart skipped (CLI already updated)'
    };
}

export async function restartWslFpm(
    wslDistro: string,
    phpVersion: string,
    rt: Pick<XdebugRuntime, 'runCmd'>
): Promise<{ status: 'done'; detail: string }> {
    const majorMinor = phpVersion.split('.').slice(0, 2).join('.');
    const fpmCmd = `service php${majorMinor}-fpm restart 2>/dev/null || service php-fpm restart 2>/dev/null || systemctl restart php${majorMinor}-fpm 2>/dev/null || true`;
    await rt.runCmd('wsl', ['-d', wslDistro, '-u', 'root', '--', 'sh', '-lc', fpmCmd], { timeout: 10_000 });
    return { status: 'done', detail: `WSL (${wslDistro}) PHP reloaded` };
}
