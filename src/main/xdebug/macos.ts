import path from 'path';
import type { XdebugRuntime } from './types.ts';

export async function detectMacHerdPhp(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'existsSync' | 'runCmd'>
): Promise<string | null> {
    const herdBin = path.join(rt.homedir(), 'Library/Application Support/Herd/bin');
    const herdCli = path.join(herdBin, 'herd');
    if (rt.existsSync(herdCli)) {
        const which = await rt.runCmd(herdCli, ['which-php'], { cwd: projectPath || undefined, timeout: 4000 });
        if (which.ok && which.stdout.trim() && rt.existsSync(which.stdout.trim())) {
            return which.stdout.trim();
        }
    }
    const herdPhp = path.join(herdBin, 'php');
    return rt.existsSync(herdPhp) ? herdPhp : null;
}

export function macHerdBundledExtensionPath(
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'arch'>
): string {
    const herdXdebugDir = path.join(rt.homedir(), 'Library/Application Support/Herd/bin/xdebug');
    const compact = majorMinor.replace('.', '');
    const candidateArm = path.join(herdXdebugDir, `xdebug-${compact}-arm64.so`);
    const candidateX64 = path.join(herdXdebugDir, `xdebug-${compact}-x86_64.so`);
    return rt.arch === 'arm64' ? candidateArm : candidateX64;
}

export async function installMacHerdXdebug(
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'arch' | 'existsSync' | 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; extensionPath?: string; detail: string } | { ok: false; error: string }> {
    const archFile = macHerdBundledExtensionPath(majorMinor, rt);
    if (rt.existsSync(archFile)) {
        return {
            ok: true,
            extensionPath: archFile,
            detail: `Found Herd bundled extension (${path.basename(archFile)})`
        };
    }
    const res = await rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return {
            ok: false,
            error: `Could not locate Herd bundled Xdebug for PHP ${majorMinor} and pecl install failed.`
        };
    }
    return { ok: true, detail: 'Installed via PECL' };
}

export async function installMacLocalXdebug(
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    let res = await rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
    logs.push(res.stdout, res.stderr);
    if (!res.ok && majorMinor) {
        res = await rt.runCmd('brew', ['install', `shivammathur/extensions/xdebug@${majorMinor}`], {
            timeout: 120_000
        });
        logs.push(res.stdout, res.stderr);
    }
    if (!res.ok) {
        return { ok: false, error: 'Automatic installation via PECL/Homebrew failed.' };
    }
    return { ok: true, detail: 'Installed Xdebug extension' };
}

export async function restartMacHerd(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'homedir' | 'existsSync' | 'runCmd'>,
    logs: string[]
): Promise<{ status: 'done' | 'skipped'; detail: string }> {
    const herdCli = path.join(rt.homedir(), 'Library/Application Support/Herd/bin/herd');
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
