import path from 'path';
import {
    configureDockerXdebug,
    detectDockerService,
    installDockerXdebug,
    restartDockerXdebug
} from './docker.ts';
import {
    buildCopyToAiPrompt,
    buildXdebugIniBlock,
    detectPhpStormServerName,
    evaluateXdebugStatus,
    parsePhpProbeOutput,
    PROBE_PHP_SCRIPT,
    upsertManagedIniBlock
} from './ini.ts';
import {
    installLinuxXdebug,
    resolveLinuxDockerClientHost,
    restartLinuxFpm,
    writeLinuxIniWithSudo
} from './linux.ts';
import {
    detectMacHerdPhp,
    installMacHerdXdebug,
    installMacLocalXdebug,
    macHerdBundledExtensionPath,
    restartMacHerd
} from './macos.ts';
import { createDefaultRuntime, execPhpInEnv, waitForDockerPhp } from './runtime.ts';
import type {
    WizardStep,
    XdebugEnvironmentInfo,
    XdebugEnvKind,
    XdebugInstallStrategy,
    XdebugPlannedAction,
    XdebugRestartStrategy,
    XdebugRuntime,
    XdebugSetupPlan,
    XdebugSetupResult
} from './types.ts';
import {
    configureWslIni,
    detectWindowsHerdPhp,
    detectWslDistro,
    findWindowsXdebugDll,
    installWindowsXdebug,
    installWslXdebug,
    resolveWslGatewayHost,
    restartWindowsHerd,
    restartWslFpm
} from './windows.ts';

export async function detectXdebugEnvironment(
    projectPath: string,
    opts: { wslConfig?: string; expectedPort?: number; runtime?: Partial<XdebugRuntime> } = {}
): Promise<XdebugEnvironmentInfo> {
    const rt = createDefaultRuntime(opts.runtime);
    const expectedPort = opts.expectedPort ?? 9003;
    let kind: XdebugEnvKind = 'local';
    let label = 'Local PHP';
    let phpBin = 'php';
    let dockerService: string | undefined;
    let dockerStopped = false;
    let dockerEnvKeys: { modeKey: string; configKey?: string; ideConfigKey?: string } | null = null;
    let wslDistro: string | undefined;

    const wsl = detectWslDistro(projectPath, opts.wslConfig, rt.platform);
    if (wsl) {
        kind = 'wsl';
        wslDistro = wsl;
        label = `WSL (${wsl})`;
        phpBin = 'php';
    } else {
        const docker = await detectDockerService(projectPath, rt);
        if (docker) {
            kind = 'docker';
            dockerService = docker.service;
            dockerStopped = docker.stopped;
            dockerEnvKeys = docker.envKeys;
            label = `Docker (${docker.service})`;
            phpBin = 'php';
        } else {
            const herdPhp =
                rt.platform === 'darwin'
                    ? await detectMacHerdPhp(projectPath, rt)
                    : rt.platform === 'win32'
                      ? await detectWindowsHerdPhp(projectPath, rt)
                      : null;
            if (herdPhp) {
                kind = 'herd';
                label = 'Laravel Herd';
                phpBin = herdPhp;
            }
        }
    }

    let expectedClientHost = kind === 'docker' ? 'host.docker.internal' : '127.0.0.1';
    if (kind === 'wsl' && wslDistro) {
        const ip = await resolveWslGatewayHost(wslDistro, rt);
        if (ip) expectedClientHost = ip;
    } else if (kind === 'docker' && dockerService && !dockerStopped && rt.platform === 'linux') {
        const resolved = await resolveLinuxDockerClientHost(projectPath, dockerService, rt);
        if (resolved) expectedClientHost = resolved;
    }
    const phpStormServerName = detectPhpStormServerName(
        projectPath,
        dockerService || (projectPath ? path.basename(projectPath) : 'localhost'),
        rt
    );

    if (kind === 'docker' && dockerStopped) {
        return {
            kind,
            label: `${label} · stopped`,
            phpBin,
            phpVersion: '',
            installed: false,
            xdebugVersion: null,
            mode: '',
            phpStormServerName,
            clientHost: '',
            clientPort: expectedPort,
            startWithRequest: '',
            loadedIni: null,
            scanDir: null,
            dockerService,
            dockerStopped: true,
            dockerEnvKeys,
            status: 'needs_config',
            issues: [`Docker Compose service "${dockerService}" is not running. LaraDumps can start and configure it automatically.`],
            expectedClientHost,
            expectedClientPort: expectedPort,
            projectPath,
            os: rt.platform
        };
    }

    const probeRes = await execPhpInEnv(
        { kind, phpBin, dockerService, wslDistro, projectPath },
        ['-r', PROBE_PHP_SCRIPT],
        8000,
        rt.runCmd
    );

    const parsed = probeRes.ok
        ? parsePhpProbeOutput(probeRes.stdout)
        : {
              phpVersion: '',
              phpBinaryPath: null,
              installed: false,
              xdebugVersion: null,
              mode: '',
              iniMode: '',
              envXdebugMode: '',
              envXdebugConfig: '',
              envPhpIdeConfig: '',
              ideKey: '',
              containerWorkdir: null,
              clientHost: '',
              clientPort: expectedPort,
              discoverClientHost: false,
              startWithRequest: '',
              loadedIni: null,
              scanDir: null,
              fpmScanDir: null
          };

    const { status, issues } = evaluateXdebugStatus(parsed, expectedPort, {
        isDocker: kind === 'docker',
        expectedClientHost,
        armedOnStart: kind === 'docker' && Boolean(dockerEnvKeys)
    });
    const fullLabel = parsed.phpVersion ? `${label} · PHP ${parsed.phpVersion}` : label;

    return {
        kind,
        label: fullLabel,
        phpBin,
        phpBinaryPath: parsed.phpBinaryPath,
        phpVersion: parsed.phpVersion,
        installed: parsed.installed,
        xdebugVersion: parsed.xdebugVersion,
        mode: parsed.mode,
        envXdebugMode: parsed.envXdebugMode || undefined,
        envXdebugConfig: parsed.envXdebugConfig || undefined,
        envPhpIdeConfig: parsed.envPhpIdeConfig || undefined,
        ideKey: parsed.ideKey || undefined,
        containerWorkdir: parsed.containerWorkdir,
        phpStormServerName,
        clientHost: parsed.clientHost,
        clientPort: parsed.clientPort,
        discoverClientHost: parsed.discoverClientHost,
        startWithRequest: parsed.startWithRequest,
        loadedIni: parsed.loadedIni,
        scanDir: parsed.scanDir,
        fpmScanDir: parsed.fpmScanDir,
        dockerService,
        dockerStopped: false,
        dockerEnvKeys,
        wslDistro,
        status,
        issues,
        expectedClientHost,
        expectedClientPort: expectedPort,
        projectPath,
        os: rt.platform
    };
}

function resolveInstallStrategy(info: XdebugEnvironmentInfo): XdebugInstallStrategy {
    if (info.installed) return 'skip';
    if (info.kind === 'docker' && info.dockerService) return 'docker';
    if (info.kind === 'wsl' && info.wslDistro) return 'wsl';
    if (info.kind === 'herd' && info.os === 'darwin') return 'macos-herd';
    if (info.os === 'win32') return 'windows-dll';
    if (info.os === 'darwin') return 'macos-pecl-brew';
    if (info.os === 'linux') return 'linux-pkg';
    return 'pecl';
}

function resolveRestartStrategy(info: XdebugEnvironmentInfo): XdebugRestartStrategy {
    if (info.kind === 'docker' && info.dockerService) return 'docker';
    if (info.kind === 'herd') return 'herd';
    if (info.kind === 'wsl' && info.wslDistro) return 'wsl-fpm';
    if (info.os === 'linux') return 'linux-fpm';
    return 'none';
}

export function planXdebugSetup(
    info: XdebugEnvironmentInfo,
    opts: { expectedPort?: number; runtime?: Partial<XdebugRuntime> } = {}
): XdebugSetupPlan {
    const rt = createDefaultRuntime(opts.runtime);
    const expectedPort = opts.expectedPort ?? info.expectedClientPort ?? 9003;
    const installStrategy = resolveInstallStrategy(info);
    const restartStrategy = resolveRestartStrategy(info);
    const actions: XdebugPlannedAction[] = [];
    const targetFiles: string[] = [];
    const majorMinor = info.phpVersion.split('.').slice(0, 2).join('.');

    if (installStrategy !== 'skip') {
        const target =
            installStrategy === 'docker'
                ? info.dockerService!
                : installStrategy === 'wsl'
                  ? info.wslDistro!
                  : installStrategy === 'macos-herd'
                    ? macHerdBundledExtensionPath(majorMinor, rt)
                    : installStrategy === 'windows-dll'
                      ? findWindowsXdebugDll(info.phpBinaryPath, majorMinor, rt.homedir(), rt) || 'php_xdebug.dll'
                      : info.phpBin;
        actions.push({
            kind: 'install',
            target,
            description: `Install Xdebug using strategy "${installStrategy}"`
        });
    }

    if (info.kind === 'docker' && info.dockerService) {
        if (info.projectPath && (info.dockerEnvKeys || rt.existsSync(path.join(info.projectPath, '.env')))) {
            const envFile = path.join(info.projectPath, '.env');
            targetFiles.push(envFile);
            actions.push({
                kind: 'update-env',
                target: envFile,
                description: 'Update Docker Xdebug environment variables'
            });
        }
        if (info.projectPath && info.containerWorkdir) {
            const yamlFile = path.join(info.projectPath, 'laradumps.yaml');
            if (rt.existsSync(yamlFile)) {
                targetFiles.push(yamlFile);
                actions.push({
                    kind: 'update-yaml',
                    target: yamlFile,
                    description: 'Ensure project.workdir and project.path are set in laradumps.yaml'
                });
            }
        }
        const scanDirs = [info.scanDir || '/usr/local/etc/php/conf.d'];
        if (info.fpmScanDir && !scanDirs.includes(info.fpmScanDir)) {
            scanDirs.push(info.fpmScanDir);
        }
        for (const dir of scanDirs) {
            const iniPath = `${dir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`;
            targetFiles.push(iniPath);
            actions.push({
                kind: 'write-ini',
                target: iniPath,
                description: `Write Xdebug configuration in Docker container "${info.dockerService}"`
            });
        }
    } else if (info.kind === 'wsl' && info.wslDistro) {
        const targets: string[] = [];
        if (info.scanDir) targets.push(`${info.scanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
        if (info.fpmScanDir) targets.push(`${info.fpmScanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
        if (!targets.length && info.loadedIni) targets.push(info.loadedIni);
        for (const target of targets) {
            targetFiles.push(target);
            actions.push({
                kind: 'write-ini',
                target,
                description: `Write Xdebug configuration in WSL (${info.wslDistro})`
            });
        }
    } else if (info.scanDir && rt.existsSync(info.scanDir)) {
        const cliIni = path.join(info.scanDir, '99-laradumps-xdebug.ini');
        targetFiles.push(cliIni);
        actions.push({ kind: 'write-ini', target: cliIni, description: `Write ${cliIni}` });
        if (info.fpmScanDir && rt.existsSync(info.fpmScanDir)) {
            const fpmIni = path.join(info.fpmScanDir, '99-laradumps-xdebug.ini');
            targetFiles.push(fpmIni);
            actions.push({ kind: 'write-ini', target: fpmIni, description: `Write ${fpmIni}` });
        }
    } else if (info.loadedIni && rt.existsSync(info.loadedIni)) {
        targetFiles.push(info.loadedIni);
        actions.push({
            kind: 'write-ini',
            target: info.loadedIni,
            description: `Update managed Xdebug block in ${info.loadedIni}`
        });
    }

    if (restartStrategy !== 'none') {
        actions.push({
            kind: 'restart',
            target: info.dockerService || info.wslDistro || info.label,
            description: `Restart runtime using "${restartStrategy}"`
        });
    }

    return {
        installStrategy,
        restartStrategy,
        expectedPort,
        targetFiles,
        actions
    };
}

type SetupContext = {
    rt: XdebugRuntime;
    logs: string[];
    setStep: (id: string, patch: Partial<WizardStep>) => void;
    fail: (stepId: string, error: string, info: XdebugEnvironmentInfo) => XdebugSetupResult;
};

async function runInstallStage(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    plan: XdebugSetupPlan,
    ctx: SetupContext
): Promise<
    | { ok: true; extensionPath?: string; installedInDockerContainer: boolean }
    | { ok: false; result: XdebugSetupResult }
> {
    if (plan.installStrategy === 'skip') {
        ctx.setStep('install', {
            status: 'skipped',
            detail: `Already installed (Xdebug ${info.xdebugVersion || '3.x'})`
        });
        return { ok: true, installedInDockerContainer: false };
    }

    ctx.setStep('install', { status: 'running', detail: `Installing for ${info.label}…` });
    const majorMinor = info.phpVersion.split('.').slice(0, 2).join('.');

    if (plan.installStrategy === 'docker') {
        const res = await installDockerXdebug(projectPath, info.dockerService!, majorMinor, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, installedInDockerContainer: true };
    }

    if (plan.installStrategy === 'wsl') {
        const res = await installWslXdebug(info.wslDistro!, majorMinor, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, installedInDockerContainer: false };
    }

    if (plan.installStrategy === 'macos-herd') {
        const res = await installMacHerdXdebug(majorMinor, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, extensionPath: res.extensionPath, installedInDockerContainer: false };
    }

    if (plan.installStrategy === 'windows-dll') {
        const res = installWindowsXdebug(info, majorMinor, ctx.rt);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, extensionPath: res.extensionPath, installedInDockerContainer: false };
    }

    if (plan.installStrategy === 'macos-pecl-brew') {
        const res = await installMacLocalXdebug(majorMinor, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, installedInDockerContainer: false };
    }

    if (plan.installStrategy === 'linux-pkg') {
        const res = await installLinuxXdebug(majorMinor, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('install', res.error, info) };
        ctx.setStep('install', { status: 'done', detail: res.detail });
        return { ok: true, installedInDockerContainer: false };
    }

    const res = await ctx.rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
    ctx.logs.push(res.stdout, res.stderr);
    if (!res.ok) {
        return { ok: false, result: ctx.fail('install', 'Automatic installation via PECL/Homebrew failed.', info) };
    }
    ctx.setStep('install', { status: 'done', detail: 'Installed Xdebug extension' });
    return { ok: true, installedInDockerContainer: false };
}

async function runConfigureStage(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    expectedPort: number,
    extensionPath: string | undefined,
    ctx: SetupContext
): Promise<{ ok: true; iniBlock: string; updatedDockerEnvFile: boolean } | { ok: false; result: XdebugSetupResult }> {
    ctx.setStep('configure', { status: 'running', detail: `Applying xdebug.mode=debug & port ${expectedPort}…` });
    const iniBlock = buildXdebugIniBlock({
        clientHost: info.expectedClientHost,
        clientPort: expectedPort,
        zendExtension: extensionPath,
        isDocker: info.kind === 'docker' || info.kind === 'wsl'
    });

    if (info.kind === 'docker' && info.dockerService) {
        const res = await configureDockerXdebug(projectPath, info, expectedPort, iniBlock, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('configure', res.error, info) };
        ctx.setStep('configure', { status: 'done', detail: res.detail });
        return { ok: true, iniBlock, updatedDockerEnvFile: res.updatedEnv };
    }

    if (info.kind === 'wsl' && info.wslDistro) {
        const res = await configureWslIni(info, iniBlock, ctx.rt, ctx.logs);
        if (!res.ok) return { ok: false, result: ctx.fail('configure', res.error, info) };
        ctx.setStep('configure', { status: 'done', detail: res.detail });
        return { ok: true, iniBlock, updatedDockerEnvFile: false };
    }

    try {
        if (info.scanDir && ctx.rt.existsSync(info.scanDir)) {
            const targetFile = path.join(info.scanDir, '99-laradumps-xdebug.ini');
            ctx.rt.writeFileSync(targetFile, iniBlock, 'utf8');
            if (info.fpmScanDir && ctx.rt.existsSync(info.fpmScanDir)) {
                ctx.rt.writeFileSync(path.join(info.fpmScanDir, '99-laradumps-xdebug.ini'), iniBlock, 'utf8');
            }
            ctx.setStep('configure', { status: 'done', detail: `Wrote ${targetFile}` });
            return { ok: true, iniBlock, updatedDockerEnvFile: false };
        }
        if (info.loadedIni && ctx.rt.existsSync(info.loadedIni)) {
            const current = ctx.rt.readFileSync(info.loadedIni, 'utf8');
            const updated = upsertManagedIniBlock(current, iniBlock);
            ctx.rt.writeFileSync(info.loadedIni, updated, 'utf8');
            ctx.setStep('configure', { status: 'done', detail: `Updated ${info.loadedIni}` });
            return { ok: true, iniBlock, updatedDockerEnvFile: false };
        }
        return {
            ok: false,
            result: ctx.fail('configure', 'Could not locate a writable php.ini or conf.d directory.', info)
        };
    } catch (err: any) {
        if (ctx.rt.platform === 'linux' && info.scanDir) {
            const sudoRes = await writeLinuxIniWithSudo(info, iniBlock, err, ctx.rt, ctx.logs);
            if (!sudoRes.ok) return { ok: false, result: ctx.fail('configure', sudoRes.error, info) };
            ctx.setStep('configure', { status: 'done', detail: sudoRes.detail });
            return { ok: true, iniBlock, updatedDockerEnvFile: false };
        }
        ctx.logs.push(String(err?.message ?? err));
        return {
            ok: false,
            result: ctx.fail('configure', `Failed to write PHP ini file: ${err?.message ?? 'permission denied'}`, info)
        };
    }
}

async function runRestartStage(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    plan: XdebugSetupPlan,
    iniBlock: string,
    updatedDockerEnvFile: boolean,
    installedInDockerContainer: boolean,
    ctx: SetupContext
): Promise<{ ok: true } | { ok: false; result: XdebugSetupResult }> {
    if (plan.restartStrategy === 'docker') {
        const res = await restartDockerXdebug(
            projectPath,
            info,
            iniBlock,
            updatedDockerEnvFile,
            installedInDockerContainer,
            ctx.rt,
            ctx.logs,
            (detail) => ctx.setStep('restart', { status: 'running', detail })
        );
        if (!res.ok) return { ok: false, result: ctx.fail('restart', res.error, info) };
        ctx.setStep('restart', { status: 'done', detail: res.detail });
        return { ok: true };
    }

    if (plan.restartStrategy === 'herd') {
        if (ctx.rt.platform === 'darwin') {
            const herdCli = path.join(ctx.rt.homedir(), 'Library/Application Support/Herd/bin/herd');
            if (ctx.rt.existsSync(herdCli)) {
                ctx.setStep('restart', { status: 'running', detail: 'Restarting Herd PHP services…' });
                const res = await restartMacHerd(projectPath, ctx.rt, ctx.logs);
                ctx.setStep('restart', res);
                return { ok: true };
            }
        } else if (ctx.rt.platform === 'win32') {
            const herdCli = path.join(ctx.rt.homedir(), '.config', 'herd', 'bin', 'herd.bat');
            if (ctx.rt.existsSync(herdCli)) {
                ctx.setStep('restart', { status: 'running', detail: 'Restarting Herd PHP services…' });
                const res = await restartWindowsHerd(projectPath, ctx.rt, ctx.logs);
                ctx.setStep('restart', res);
                return { ok: true };
            }
        }
        ctx.setStep('restart', { status: 'skipped', detail: 'No restart required' });
        return { ok: true };
    }

    if (plan.restartStrategy === 'wsl-fpm') {
        ctx.setStep('restart', { status: 'running', detail: `Reloading PHP-FPM in WSL (${info.wslDistro})…` });
        const res = await restartWslFpm(info.wslDistro!, info.phpVersion, ctx.rt);
        ctx.setStep('restart', res);
        return { ok: true };
    }

    if (plan.restartStrategy === 'linux-fpm') {
        const res = await restartLinuxFpm(info.phpVersion, ctx.rt);
        ctx.setStep('restart', res);
        return { ok: true };
    }

    ctx.setStep('restart', { status: 'skipped', detail: 'No container restart required' });
    return { ok: true };
}

export async function applyXdebugSetup(
    projectPath: string,
    info: XdebugEnvironmentInfo,
    plan: XdebugSetupPlan,
    ctx: SetupContext
): Promise<{ ok: true } | { ok: false; result: XdebugSetupResult }> {
    const install = await runInstallStage(projectPath, info, plan, ctx);
    if (!install.ok) return install;

    const configure = await runConfigureStage(projectPath, info, plan.expectedPort, install.extensionPath, ctx);
    if (!configure.ok) return configure;

    return runRestartStage(
        projectPath,
        info,
        plan,
        configure.iniBlock,
        configure.updatedDockerEnvFile,
        install.installedInDockerContainer,
        ctx
    );
}

export async function verifyXdebugSetup(
    projectPath: string,
    opts: {
        wslConfig?: string;
        expectedPort: number;
        probeConnection?: (port: number) => Promise<boolean>;
    },
    ctx: SetupContext
): Promise<{ ok: true; info: XdebugEnvironmentInfo } | { ok: false; result: XdebugSetupResult }> {
    ctx.setStep('verify', { status: 'running', detail: 'Re-checking PHP runtime…' });
    const verified = await detectXdebugEnvironment(projectPath, {
        wslConfig: opts.wslConfig,
        expectedPort: opts.expectedPort,
        runtime: ctx.rt
    });
    if (verified.status !== 'ready') {
        return {
            ok: false,
            result: ctx.fail('verify', verified.issues.join(' ') || 'Xdebug is still not active in PHP.', verified)
        };
    }
    ctx.setStep('verify', {
        status: 'done',
        detail: `Xdebug ${verified.xdebugVersion || '3.x'} active (mode=${verified.mode}, host=${verified.clientHost || verified.expectedClientHost}, port=${verified.clientPort})`
    });

    ctx.setStep('connect', { status: 'running', detail: `Testing DBGp handshake on :${opts.expectedPort}…` });
    if (opts.probeConnection) {
        const probePromise = opts.probeConnection(opts.expectedPort);
        const triggerPromise = execPhpInEnv(
            verified,
            [
                '-dxdebug.mode=debug',
                '-dxdebug.start_with_request=yes',
                `-dxdebug.client_host=${verified.expectedClientHost}`,
                `-dxdebug.client_port=${opts.expectedPort}`,
                '-r',
                'echo "ok";'
            ],
            8000,
            ctx.rt.runCmd
        );
        const [connected, triggerRes] = await Promise.all([probePromise, triggerPromise]);
        if (!triggerRes.ok) ctx.logs.push(triggerRes.stderr);
        if (!connected) {
            return {
                ok: false,
                result: ctx.fail(
                    'connect',
                    `Xdebug is configured in PHP, but the test connection to LaraDumps on port ${opts.expectedPort} timed out. Check if another IDE (like PhpStorm) is listening on port ${opts.expectedPort}.`,
                    verified
                )
            };
        }
        ctx.setStep('connect', { status: 'done', detail: `Connected on :${opts.expectedPort}` });
    } else {
        ctx.setStep('connect', { status: 'done', detail: `Ready to listen on :${opts.expectedPort}` });
    }

    return { ok: true, info: verified };
}

export async function runXdebugAutoSetup(
    projectPath: string,
    opts: {
        wslConfig?: string;
        expectedPort?: number;
        onProgress?: (steps: WizardStep[]) => void;
        probeConnection?: (port: number) => Promise<boolean>;
        runtime?: Partial<XdebugRuntime>;
    } = {}
): Promise<XdebugSetupResult> {
    const rt = createDefaultRuntime(opts.runtime);
    const expectedPort = opts.expectedPort ?? 9003;
    const logs: string[] = [];
    const steps: WizardStep[] = [
        { id: 'detect', label: 'Detecting PHP environment', status: 'running' },
        { id: 'install', label: 'Installing Xdebug extension', status: 'pending' },
        { id: 'configure', label: 'Configuring Xdebug & environment variables', status: 'pending' },
        { id: 'restart', label: 'Restarting runtime / container', status: 'pending' },
        { id: 'verify', label: 'Verifying PHP & Xdebug module', status: 'pending' },
        { id: 'connect', label: 'Testing connection with LaraDumps', status: 'pending' }
    ];
    const emit = () => opts.onProgress?.(steps.map((s) => ({ ...s })));
    const setStep = (id: string, patch: Partial<WizardStep>) => {
        const s = steps.find((item) => item.id === id);
        if (s) Object.assign(s, patch);
        emit();
    };
    const fail = (stepId: string, error: string, info: XdebugEnvironmentInfo): XdebugSetupResult => {
        setStep(stepId, { status: 'error', detail: error });
        const joinedLogs = logs.join('\n').trim();
        return {
            ok: false,
            steps,
            error,
            logs: joinedLogs,
            info,
            aiPrompt: buildCopyToAiPrompt(info, steps, error, joinedLogs)
        };
    };

    const ctx: SetupContext = { rt, logs, setStep, fail };

    emit();

    let info = await detectXdebugEnvironment(projectPath, { wslConfig: opts.wslConfig, expectedPort, runtime: rt });
    if (info.kind === 'docker' && info.dockerService && info.dockerStopped) {
        setStep('detect', { status: 'running', detail: `Starting stopped Docker service "${info.dockerService}"…` });
        const up = await rt.runCmd('docker', ['compose', 'up', '-d', info.dockerService], {
            cwd: projectPath || undefined,
            timeout: 60_000
        });
        logs.push(up.stdout, up.stderr);
        if (!up.ok) {
            return fail('detect', `Could not start Docker service "${info.dockerService}".`, info);
        }
        await waitForDockerPhp(projectPath, info.dockerService, 15_000, rt);
        info = await detectXdebugEnvironment(projectPath, { wslConfig: opts.wslConfig, expectedPort, runtime: rt });
    }
    if (info.status === 'no_php') {
        return fail('detect', 'PHP binary was not found. Make sure PHP, Herd, Docker, or WSL is available.', info);
    }
    setStep('detect', { status: 'done', detail: info.label });

    const plan = planXdebugSetup(info, { expectedPort, runtime: rt });

    const applied = await applyXdebugSetup(projectPath, info, plan, ctx);
    if (!applied.ok) return applied.result;

    const verified = await verifyXdebugSetup(
        projectPath,
        { wslConfig: opts.wslConfig, expectedPort, probeConnection: opts.probeConnection },
        ctx
    );
    if (!verified.ok) return verified.result;

    const joinedLogs = logs.join('\n').trim();
    return {
        ok: true,
        steps,
        logs: joinedLogs,
        info: verified.info,
        aiPrompt: buildCopyToAiPrompt(verified.info, steps, undefined, joinedLogs)
    };
}
