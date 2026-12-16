import path from 'path';
import * as yaml from 'js-yaml';
import { detectComposeXdebugEnvKeys, envWithXdebugMode, rankDockerPhpServices, upsertEnvVars } from './ini.ts';
import { createDefaultRuntime, waitForDockerPhp } from './runtime.ts';
import type { XdebugEnvironmentInfo, XdebugRuntime } from './types.ts';

function readComposeContent(projectPath: string, rt: Pick<XdebugRuntime, 'existsSync' | 'readFileSync'>): string {
    const files = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml', 'docker-compose.override.yml'];
    const parts: string[] = [];
    for (const f of files) {
        const full = path.join(projectPath, f);
        if (rt.existsSync(full)) {
            try {
                parts.push(rt.readFileSync(full, 'utf8'));
            } catch {}
        }
    }
    return parts.join('\n');
}

export async function detectDockerService(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'existsSync' | 'readFileSync' | 'runCmd'>
): Promise<{
    service: string;
    stopped: boolean;
    envKeys: { modeKey: string; configKey?: string; ideConfigKey?: string } | null;
} | null> {
    if (!projectPath) return null;
    const composeContent = readComposeContent(projectPath, rt);
    if (!composeContent) return null;

    const envKeys = detectComposeXdebugEnvKeys(composeContent);

    const ps = await rt.runCmd('docker', ['compose', 'ps', '--services', '--status', 'running'], {
        cwd: projectPath,
        timeout: 6000
    });
    if (ps.ok && ps.stdout.trim()) {
        const running = ps.stdout
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
        const candidates = rankDockerPhpServices(running, composeContent);
        for (const svc of candidates) {
            const check = await rt.runCmd('docker', ['compose', 'exec', '-T', svc, 'php', '-v'], {
                cwd: projectPath,
                timeout: 4500
            });
            if (check.ok) {
                return { service: svc, stopped: false, envKeys };
            }
        }
    }

    const cfg = await rt.runCmd('docker', ['compose', 'config', '--services'], {
        cwd: projectPath,
        timeout: 6000
    });
    if (cfg.ok && cfg.stdout.trim()) {
        const defined = cfg.stdout
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
        const candidates = rankDockerPhpServices(defined, composeContent);
        if (candidates.length > 0 && (envKeys || /LARAVEL_SAIL|sail-\d|php/i.test(composeContent))) {
            return { service: candidates[0], stopped: true, envKeys };
        }
    }

    return null;
}

export async function writeDockerIni(
    projectPath: string,
    service: string,
    scanDirs: string[],
    iniBlock: string,
    rt: Pick<XdebugRuntime, 'runCmd'>
) {
    const b64 = Buffer.from(iniBlock, 'utf8').toString('base64');
    const cmds = scanDirs.map((dir) => {
        const clean = dir.replace(/\/$/, '');
        return `mkdir -p "${clean}" && echo "${b64}" | base64 -d > "${clean}/99-laradumps-xdebug.ini"`;
    });
    return rt.runCmd(
        'docker',
        ['compose', 'exec', '-T', '-u', 'root', service, 'sh', '-lc', cmds.join(' && ')],
        { cwd: projectPath || undefined, timeout: 15_000 }
    );
}

export async function installDockerXdebug(
    projectPath: string,
    dockerService: string,
    majorMinor: string,
    rt: Pick<XdebugRuntime, 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const alpineVer = majorMinor.replace('.', '');
    const cmd = [
        'if command -v docker-php-ext-enable >/dev/null 2>&1; then pecl install xdebug && docker-php-ext-enable xdebug;',
        `elif command -v apt-get >/dev/null 2>&1; then apt-get update && (apt-get install -y php${majorMinor}-xdebug || apt-get install -y php-xdebug);`,
        `elif command -v apk >/dev/null 2>&1; then apk add --no-cache php${alpineVer}-pecl-xdebug || apk add --no-cache php-pecl-xdebug;`,
        'else pecl install xdebug; fi'
    ].join(' ');
    const res = await rt.runCmd(
        'docker',
        ['compose', 'exec', '-T', '-u', 'root', dockerService, 'sh', '-lc', cmd],
        { cwd: projectPath || undefined, timeout: 150_000 }
    );
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return { ok: false, error: `Failed to install Xdebug inside Docker service "${dockerService}".` };
    }
    return { ok: true, detail: `Installed inside container "${dockerService}"` };
}

export async function configureDockerXdebug(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    expectedPort: number,
    iniBlock: string,
    rt: Pick<XdebugRuntime, 'existsSync' | 'readFileSync' | 'writeFileSync' | 'runCmd'>,
    logs: string[]
): Promise<{ ok: true; detail: string; updatedEnv: boolean } | { ok: false; error: string }> {
    const details: string[] = [];
    let updatedEnv = false;
    const service = info.dockerService!;

    if (projectPath && (info.dockerEnvKeys || rt.existsSync(path.join(projectPath, '.env')))) {
        const envFile = path.join(projectPath, '.env');
        try {
            const currentEnv = rt.existsSync(envFile) ? rt.readFileSync(envFile, 'utf8') : '';
            const updates: Record<string, string> = {};
            if (info.dockerEnvKeys) {
                updates[info.dockerEnvKeys.modeKey] = 'debug';
                if (info.dockerEnvKeys.configKey) {
                    updates[info.dockerEnvKeys.configKey] =
                        `client_host=${info.expectedClientHost} client_port=${expectedPort} idekey=PHPSTORM discover_client_host=1`;
                }
            }
            const ideKey = info.dockerEnvKeys?.ideConfigKey || 'PHP_IDE_CONFIG';
            const serverName = info.phpStormServerName || service;
            updates[ideKey] = `serverName=${serverName}`;

            rt.writeFileSync(envFile, upsertEnvVars(currentEnv, updates), 'utf8');
            updatedEnv = Boolean(info.dockerEnvKeys);
            details.push(`Updated .env (${Object.keys(updates).join(', ')})`);
        } catch (err: any) {
            logs.push(String(err?.message ?? err));
            return { ok: false, error: `Failed to update ${envFile}: ${err?.message ?? 'permission denied'}` };
        }
    }

    if (projectPath && info.containerWorkdir) {
        const yamlFile = path.join(projectPath, 'laradumps.yaml');
        if (rt.existsSync(yamlFile)) {
            try {
                const data = (yaml.load(rt.readFileSync(yamlFile, 'utf8')) || {}) as Record<string, any>;
                data.project = data.project || {};
                const normalizedWorkdir = info.containerWorkdir.endsWith('/')
                    ? info.containerWorkdir
                    : `${info.containerWorkdir}/`;
                const normalizedPath = projectPath.endsWith('/') ? projectPath : `${projectPath}/`;
                let changed = false;
                if (!data.project.workdir) {
                    data.project.workdir = normalizedWorkdir;
                    changed = true;
                }
                if (!data.project.path) {
                    data.project.path = normalizedPath;
                    changed = true;
                }
                if (changed) {
                    rt.writeFileSync(yamlFile, yaml.dump(data), 'utf8');
                    details.push(`Set laradumps.yaml workdir=${normalizedWorkdir}`);
                }
            } catch {}
        }
    }

    const scanDirs = [info.scanDir || '/usr/local/etc/php/conf.d'];
    if (info.fpmScanDir && !scanDirs.includes(info.fpmScanDir)) {
        scanDirs.push(info.fpmScanDir);
    }
    const res = await writeDockerIni(projectPath, service, scanDirs, iniBlock, rt);
    logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return { ok: false, error: `Failed to write Xdebug .ini inside Docker service "${service}".` };
    }
    details.push(`Wrote ${scanDirs.map((d) => `${d.replace(/\/$/, '')}/99-laradumps-xdebug.ini`).join(', ')}`);
    return { ok: true, detail: details.join(' · '), updatedEnv };
}

export async function restartDockerXdebug(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    iniBlock: string,
    updatedEnv: boolean,
    installedInContainer: boolean,
    rt: Pick<XdebugRuntime, 'runCmd' | 'sleep'>,
    logs: string[],
    onStatus: (detail: string) => void
): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const service = info.dockerService!;
    const useRecreate = updatedEnv && !installedInContainer;
    onStatus(
        useRecreate
            ? `Recreating Docker service "${service}" to apply .env…`
            : `Restarting Docker service "${service}"…`
    );

    const dockerArgs = useRecreate
        ? ['compose', 'up', '-d', '--force-recreate', '--no-deps', service]
        : ['compose', 'restart', service];
    const restartRes = await rt.runCmd('docker', dockerArgs, {
        cwd: projectPath || undefined,
        timeout: 60_000
    });
    logs.push(restartRes.stdout, restartRes.stderr);
    if (!restartRes.ok) {
        return { ok: false, error: `Failed to restart Docker service "${service}".` };
    }

    const ready = await waitForDockerPhp(projectPath, service, 15_000, rt);
    if (!ready) {
        return { ok: false, error: `Docker service "${service}" did not come back ready in time.` };
    }

    if (useRecreate) {
        const scanDirs = [info.scanDir || '/usr/local/etc/php/conf.d'];
        if (info.fpmScanDir && !scanDirs.includes(info.fpmScanDir)) {
            scanDirs.push(info.fpmScanDir);
        }
        const reIni = await writeDockerIni(projectPath, service, scanDirs, iniBlock, rt);
        logs.push(reIni.stdout, reIni.stderr);
    }

    return {
        ok: true,
        detail: useRecreate ? `Recreated "${service}" with updated .env` : `Restarted "${service}"`
    };
}

export async function setDockerXdebugMode(
    projectPath: string,
    mode: 'debug' | 'off',
    onApply: () => void = () => {},
    runtime?: Partial<XdebugRuntime>
): Promise<'unchanged' | 'applied' | 'unsupported' | 'failed'> {
    const rt = createDefaultRuntime(runtime);
    const docker = await detectDockerService(projectPath, rt);
    if (!docker || docker.stopped || !docker.envKeys) return 'unsupported';

    const envFile = path.join(projectPath, '.env');
    const next = envWithXdebugMode(
        rt.existsSync(envFile) ? rt.readFileSync(envFile, 'utf8') : '',
        docker.envKeys.modeKey,
        mode
    );
    if (next === null) return 'unchanged';

    onApply();
    rt.writeFileSync(envFile, next, 'utf8');
    const res = await rt.runCmd('docker', ['compose', 'up', '-d', '--force-recreate', '--no-deps', docker.service], {
        cwd: projectPath,
        timeout: 60_000
    });
    if (!res.ok) return 'failed';

    return (await waitForDockerPhp(projectPath, docker.service, 15_000, rt)) ? 'applied' : 'failed';
}
