import { joinOn } from './runtime.ts';
import type { XdebugEnvironmentInfo, XdebugRuntime } from './types.ts';

export async function resolveLinuxDockerClientHost(
    projectPath: string,
    dockerService: string,
    rt: Pick<XdebugRuntime, 'runCmd'>
): Promise<string | null> {
    const hostCheck = await rt.runCmd(
        'docker',
        [
            'compose',
            'exec',
            '-T',
            dockerService,
            'sh',
            '-lc',
            "if getent hosts host.docker.internal >/dev/null 2>&1 || grep -q host.docker.internal /etc/hosts 2>/dev/null; then echo host.docker.internal; else ip route 2>/dev/null | awk '/default/ {print $3; exit}'; fi"
        ],
        { cwd: projectPath || undefined, timeout: 4000 }
    );
    const resolved = hostCheck.stdout.trim();
    return hostCheck.ok && resolved ? resolved : null;
}

export async function installLinuxXdebug(
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    let res = await rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        const linuxCmd = [
            `if command -v apt-get >/dev/null 2>&1; then sudo -n apt-get update && (sudo -n apt-get install -y php${majorMinor}-xdebug || sudo -n apt-get install -y php-xdebug);`,
            'elif command -v dnf >/dev/null 2>&1; then sudo -n dnf install -y php-pecl-xdebug;',
            'elif command -v pacman >/dev/null 2>&1; then sudo -n pacman -S --noconfirm xdebug;',
            'else exit 1; fi'
        ].join(' ');
        res = await rt.runCmd('sh', ['-lc', linuxCmd], { timeout: 120_000 });
        logs.push(res.stdout, res.stderr);
    }
    if (!res.ok) {
        return {
            ok: false,
            error: 'Automatic installation requires root privileges (pecl / sudo). Use "Copy to AI" for the exact package command.'
        };
    }
    return { ok: true, detail: 'Installed Xdebug extension' };
}

export async function writeLinuxIniWithSudo(
    info: Pick<XdebugEnvironmentInfo, 'scanDir' | 'fpmScanDir'>,
    iniBlock: string,
    err: unknown,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const targets = [joinOn(info.scanDir!, '99-laradumps-xdebug.ini')];
    if (info.fpmScanDir) targets.push(joinOn(info.fpmScanDir, '99-laradumps-xdebug.ini'));
    const b64 = Buffer.from(iniBlock, 'utf8').toString('base64');
    const sudoCmd = targets
        .map((t) => `echo "${b64}" | base64 -d | sudo -n tee "${t}" >/dev/null`)
        .join(' && ');
    const sudoRes = await rt.runCmd('sh', ['-lc', sudoCmd], { timeout: 10_000 });
    logs.push(sudoRes.stdout, sudoRes.stderr);
    if (sudoRes.ok) {
        return { ok: true, detail: `Wrote ${targets.join(', ')}` };
    }
    logs.push(String((err as Error | undefined)?.message ?? err));
    return {
        ok: false,
        error: `Writing ${targets[0]} requires root privileges on Linux. Use "Copy to AI" for the exact sudo command.`
    };
}

export async function restartLinuxFpm(
    phpVersion: string,
    rt: Pick<XdebugRuntime, 'runCmd'>
): Promise<{ status: 'done' | 'skipped'; detail: string }> {
    const majorMinor = phpVersion.split('.').slice(0, 2).join('.');
    const fpmCmd = `sudo -n systemctl restart php${majorMinor}-fpm 2>/dev/null || sudo -n systemctl restart php-fpm 2>/dev/null || sudo -n service php${majorMinor}-fpm restart 2>/dev/null`;
    const res = await rt.runCmd('sh', ['-lc', fpmCmd], { timeout: 10_000 });
    return {
        status: res.ok ? 'done' : 'skipped',
        detail: res.ok ? 'Restarted Linux PHP-FPM service' : 'CLI updated (restart PHP-FPM manually if running)'
    };
}
