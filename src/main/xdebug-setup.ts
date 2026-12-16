import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import * as yaml from 'js-yaml';

const execFileAsync = promisify(execFile);

export type XdebugEnvKind = 'herd' | 'docker' | 'wsl' | 'local';

export type XdebugDetectStatus = 'ready' | 'needs_config' | 'not_installed' | 'no_php';

export interface XdebugEnvironmentInfo {
    kind: XdebugEnvKind;
    label: string;
    phpBin: string;
    phpBinaryPath?: string | null;
    phpVersion: string;
    installed: boolean;
    xdebugVersion: string | null;
    mode: string;
    envXdebugMode?: string;
    envXdebugConfig?: string;
    envPhpIdeConfig?: string;
    ideKey?: string;
    containerWorkdir?: string | null;
    phpStormServerName?: string;
    clientHost: string;
    clientPort: number;
    discoverClientHost?: boolean;
    startWithRequest: string;
    loadedIni: string | null;
    scanDir: string | null;
    fpmScanDir?: string | null;
    dockerService?: string;
    dockerStopped?: boolean;
    dockerEnvKeys?: { modeKey: string; configKey?: string; ideConfigKey?: string } | null;
    wslDistro?: string;
    status: XdebugDetectStatus;
    issues: string[];
    expectedClientHost: string;
    expectedClientPort: number;
    projectPath: string;
    os: NodeJS.Platform;
}

export type WizardStepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface WizardStep {
    id: string;
    label: string;
    status: WizardStepStatus;
    detail?: string;
}

export interface XdebugCommandResult {
    ok: boolean;
    stdout: string;
    stderr: string;
}

export interface XdebugRuntime {
    platform: NodeJS.Platform;
    arch: string;
    homedir: () => string;
    existsSync: (filePath: string) => boolean;
    readFileSync: (filePath: string, encoding: BufferEncoding) => string;
    writeFileSync: (filePath: string, data: string, encoding: BufferEncoding) => void;
    readdirSync: (dirPath: string) => string[];
    runCmd: (bin: string, args: string[], opts?: { cwd?: string; timeout?: number }) => Promise<XdebugCommandResult>;
    sleep: (ms: number) => Promise<void>;
}

export interface XdebugSetupResult {
    ok: boolean;
    steps: WizardStep[];
    error?: string;
    logs: string;
    info: XdebugEnvironmentInfo;
    aiPrompt: string;
}

const INI_MARKER_START = '; >>> LaraDumps Xdebug';
const INI_MARKER_END = '; <<< LaraDumps Xdebug';

const NON_PHP_DOCKER_SERVICES = new Set([
    'mysql',
    'mariadb',
    'postgres',
    'postgresql',
    'pgsql',
    'redis',
    'valkey',
    'memcached',
    'mailhog',
    'mailpit',
    'minio',
    'meilisearch',
    'typesense',
    'selenium',
    'soketi',
    'rabbitmq',
    'kafka',
    'elasticsearch',
    'opensearch',
    'mongo',
    'mongodb',
    'qdrant',
    'clickhouse',
    'grafana',
    'prometheus',
    'traefik',
    'caddy',
    'nginx',
    'node',
    'vite'
]);

export function buildXdebugIniBlock(opts: {
    clientHost: string;
    clientPort: number;
    zendExtension?: string;
    isDocker?: boolean;
    ideKey?: string;
}): string {
    const lines = [INI_MARKER_START];
    if (opts.zendExtension) {
        lines.push(`zend_extension="${opts.zendExtension}"`);
    }
    lines.push('xdebug.mode=debug');
    lines.push('xdebug.start_with_request=trigger');
    lines.push(`xdebug.client_host=${opts.clientHost}`);
    lines.push(`xdebug.client_port=${opts.clientPort}`);
    lines.push(`xdebug.idekey=${opts.ideKey || 'PHPSTORM'}`);
    if (opts.isDocker) {
        lines.push('xdebug.discover_client_host=1');
    }
    lines.push(INI_MARKER_END);
    return lines.join('\n') + '\n';
}

export function upsertManagedIniBlock(existingContent: string, newBlock: string): string {
    const startIdx = existingContent.indexOf(INI_MARKER_START);
    const endIdx = existingContent.indexOf(INI_MARKER_END);
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        const before = existingContent.slice(0, startIdx).replace(/\s*$/, '');
        const after = existingContent.slice(endIdx + INI_MARKER_END.length).replace(/^\s*/, '');
        return [before, newBlock.trim(), after].filter(Boolean).join('\n\n') + '\n';
    }
    const trimmed = existingContent.trimEnd();
    return trimmed ? `${trimmed}\n\n${newBlock}` : newBlock;
}

export function upsertEnvVars(existingContent: string, updates: Record<string, string>): string {
    const lines = existingContent ? existingContent.split(/\r?\n/) : [];
    const remaining = new Map(Object.entries(updates));

    const formatLine = (key: string, value: string) => {
        const needsQuotes = /\s/.test(value) && !/^["'].*["']$/.test(value);
        return `${key}=${needsQuotes ? `"${value}"` : value}`;
    };

    const nextLines = lines.map((line) => {
        const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
        if (match && remaining.has(match[1])) {
            const key = match[1];
            const val = remaining.get(key)!;
            remaining.delete(key);
            return formatLine(key, val);
        }
        return line;
    });

    if (remaining.size > 0) {
        while (nextLines.length > 0 && nextLines[nextLines.length - 1] === '') {
            nextLines.pop();
        }
        if (nextLines.length > 0) nextLines.push('');
        for (const [key, val] of remaining.entries()) {
            nextLines.push(formatLine(key, val));
        }
    }

    return nextLines.join('\n').replace(/\n*$/, '\n');
}

export function detectComposeXdebugEnvKeys(
    composeContent: string
): { modeKey: string; configKey?: string; ideConfigKey?: string } | null {
    if (!composeContent) return null;

    const ideConfigMatch = /PHP_IDE_CONFIG\s*[:=]\s*['"]?\$\{\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(composeContent);
    const ideConfigKey = ideConfigMatch ? ideConfigMatch[1] : undefined;

    const sailMode = /\$\{\s*(SAIL_XDEBUG_MODE)\b/.exec(composeContent);
    const sailConfig = /\$\{\s*(SAIL_XDEBUG_CONFIG)\b/.exec(composeContent);
    if (sailMode) {
        return {
            modeKey: sailMode[1],
            configKey: sailConfig ? sailConfig[1] : undefined,
            ideConfigKey
        };
    }

    const directMode = /XDEBUG_MODE\s*[:=]\s*['"]?\$\{\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(composeContent);
    const directConfig = /XDEBUG_CONFIG\s*[:=]\s*['"]?\$\{\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(composeContent);
    if (directMode) {
        return {
            modeKey: directMode[1],
            configKey: directConfig ? directConfig[1] : undefined,
            ideConfigKey
        };
    }

    return null;
}

export function detectPhpStormServerName(
    projectPath: string,
    fallback = 'localhost',
    rt: Pick<XdebugRuntime, 'existsSync' | 'readFileSync'> = fs
): string {
    if (projectPath) {
        for (const rel of ['.idea/php.xml', '.idea/workspace.xml']) {
            const full = path.join(projectPath, rel);
            if (!rt.existsSync(full)) continue;
            try {
                const xml = rt.readFileSync(full, 'utf8');
                const match = /<server\b[^>]*\bname="([^"]+)"/i.exec(xml);
                if (match?.[1]?.trim()) return match[1].trim();
            } catch {}
        }

        const envFile = path.join(projectPath, '.env');
        if (rt.existsSync(envFile)) {
            try {
                const envContent = rt.readFileSync(envFile, 'utf8');
                const ideMatch = /^\s*PHP_IDE_CONFIG\s*=\s*["']?serverName=([^"'\s]+)/m.exec(envContent);
                if (ideMatch?.[1]?.trim()) return ideMatch[1].trim();
                const appUrlMatch = /^\s*APP_URL\s*=\s*["']?([^"'\s#]+)/m.exec(envContent);
                if (appUrlMatch?.[1]) {
                    const host = new URL(appUrlMatch[1]).hostname;
                    if (host) return host;
                }
            } catch {}
        }
    }
    return fallback;
}

export function rankDockerPhpServices(services: string[], composeContent = ''): string[] {
    const preferred = ['laravel.test', 'app', 'php', 'php-fpm', 'fpm', 'web', 'workspace', 'backend', 'api'];

    const phpMarked = new Set<string>();
    if (composeContent) {
        for (const svc of services) {
            const escaped = svc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const blockRe = new RegExp(`^\\s{2}${escaped}:\\s*$([\\s\\S]*?)(?=^\\s{2}[A-Za-z0-9_.-]+:\\s*$|^\\S|$)`, 'm');
            const match = blockRe.exec(composeContent);
            const block = match?.[1] ?? '';
            if (
                /LARAVEL_SAIL|SAIL_XDEBUG_MODE|XDEBUG_MODE|sail-\d|php-fpm|php:\d|frankenphp|roadrunner/i.test(block)
            ) {
                phpMarked.add(svc);
            }
        }
    }

    const score = (svc: string): number => {
        const lower = svc.toLowerCase();
        if (NON_PHP_DOCKER_SERVICES.has(lower)) return -100;
        let s = 0;
        if (phpMarked.has(svc)) s += 100;
        if (lower.endsWith('.test')) s += 80;
        const prefIdx = preferred.indexOf(lower);
        if (prefIdx !== -1) s += 60 - prefIdx;
        if (/(laravel|php|app|sail|fpm|web|backend|api)/i.test(lower)) s += 20;
        return s;
    };

    return [...services]
        .filter((svc) => score(svc) > -100)
        .sort((a, b) => score(b) - score(a));
}

export function parsePhpProbeOutput(raw: string): {
    phpVersion: string;
    phpBinaryPath: string | null;
    installed: boolean;
    xdebugVersion: string | null;
    mode: string;
    iniMode: string;
    envXdebugMode: string;
    envXdebugConfig: string;
    envPhpIdeConfig: string;
    ideKey: string;
    containerWorkdir: string | null;
    clientHost: string;
    clientPort: number;
    discoverClientHost: boolean;
    startWithRequest: string;
    loadedIni: string | null;
    scanDir: string | null;
    fpmScanDir: string | null;
} {
    const lines = raw.split(/\r?\n/);
    const map: Record<string, string> = {};
    for (const line of lines) {
        const idx = line.indexOf('=');
        if (idx > 0) {
            const key = line.slice(0, idx).trim();
            if (/^[A-Z0-9_]+$/.test(key)) {
                map[key] = line.slice(idx + 1).trim();
            }
        }
    }
    const installed = map.XDEBUG_EXT === '1';
    const port = Number(map.CLIENT_PORT) || 9003;
    const loaded = map.LOADED_INI && map.LOADED_INI !== '(none)' ? map.LOADED_INI : null;
    const scan = map.SCAN_DIR && map.SCAN_DIR !== '(none)' ? map.SCAN_DIR : null;
    const fpmScan = map.FPM_SCAN_DIR && map.FPM_SCAN_DIR !== '(none)' ? map.FPM_SCAN_DIR : null;
    const iniMode = map.MODE || '';
    const effectiveMode = map.EFFECTIVE_MODE !== undefined ? map.EFFECTIVE_MODE : iniMode;
    const discover = map.DISCOVER_CLIENT_HOST === '1' || map.DISCOVER_CLIENT_HOST?.toLowerCase() === 'on';
    const cwd = map.CWD && map.CWD.startsWith('/') ? map.CWD : null;

    return {
        phpVersion: map.PHP_VERSION || '',
        phpBinaryPath: map.PHP_BINARY || null,
        installed,
        xdebugVersion: map.XDEBUG_VERSION || null,
        mode: effectiveMode,
        iniMode,
        envXdebugMode: map.ENV_XDEBUG_MODE || '',
        envXdebugConfig: map.ENV_XDEBUG_CONFIG || '',
        envPhpIdeConfig: map.ENV_PHP_IDE_CONFIG || '',
        ideKey: map.IDEKEY || '',
        containerWorkdir: cwd,
        clientHost: map.CLIENT_HOST || '',
        clientPort: port,
        discoverClientHost: discover,
        startWithRequest: map.START_WITH_REQUEST || '',
        loadedIni: loaded,
        scanDir: scan,
        fpmScanDir: fpmScan
    };
}

export function evaluateXdebugStatus(
    probe: ReturnType<typeof parsePhpProbeOutput>,
    expectedPort = 9003,
    opts: { isDocker?: boolean; expectedClientHost?: string; armedOnStart?: boolean } = {}
): { status: XdebugDetectStatus; issues: string[] } {
    if (!probe.phpVersion) {
        return { status: 'no_php', issues: ['PHP binary was not found in this environment.'] };
    }
    if (!probe.installed) {
        return { status: 'not_installed', issues: ['The Xdebug PHP extension is not installed or not loaded.'] };
    }
    const issues: string[] = [];
    const modes = probe.mode
        .split(',')
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean);

    const armedOnStart = opts.armedOnStart && probe.envXdebugMode.trim().toLowerCase() === 'off';
    if (!modes.includes('debug') && !armedOnStart) {
        if (probe.envXdebugMode) {
            issues.push(
                `XDEBUG_MODE env is "${probe.envXdebugMode}" (effective mode: "${probe.mode || 'off'}", needs "debug").`
            );
        } else {
            issues.push(`xdebug.mode is "${probe.mode || 'off'}" (needs "debug").`);
        }
    }

    const envStart = /\bstart_with_request=(\w+)/i.exec(probe.envXdebugConfig)?.[1];
    const startReq = (envStart ?? probe.startWithRequest).trim().toLowerCase() || 'default';
    if (startReq !== 'trigger' && startReq !== 'default') {
        issues.push(
            `xdebug.start_with_request is "${startReq}" (needs "trigger", so only requests with XDEBUG_TRIGGER or XDEBUG_SESSION wait for LaraDumps).`
        );
    }

    if (probe.clientPort !== expectedPort) {
        issues.push(`xdebug.client_port is ${probe.clientPort} (LaraDumps listens on ${expectedPort}).`);
    }

    if (opts.isDocker) {
        const expectedHost = opts.expectedClientHost || 'host.docker.internal';
        const hostOk =
            probe.clientHost === expectedHost ||
            probe.discoverClientHost ||
            probe.envXdebugConfig.includes(`client_host=${expectedHost}`);
        if (!hostOk) {
            issues.push(
                `xdebug.client_host is "${probe.clientHost || 'localhost'}" inside Docker (needs "${expectedHost}").`
            );
        }
    }

    return {
        status: issues.length > 0 ? 'needs_config' : 'ready',
        issues
    };
}

export function buildCopyToAiPrompt(info: XdebugEnvironmentInfo, steps: WizardStep[], error?: string, logs?: string): string {
    const stepLines = steps.length
        ? steps
              .map((s) => `- [${s.status.toUpperCase()}] ${s.label}${s.detail ? ` — ${s.detail}` : ''}`)
              .join('\n')
        : '- Detection only (setup has not been run yet)';

    const serverName = info.phpStormServerName || info.dockerService || 'localhost';

    return [
        'Help me install and configure PHP Xdebug 3 so it connects to LaraDumps (and supports PhpStorm breakpoints).',
        '',
        '### Environment',
        `- OS: ${info.os}`,
        `- Detected PHP runtime: ${info.label} (${info.kind})`,
        `- PHP binary: ${info.phpBin || 'not found'}`,
        `- PHP version: ${info.phpVersion || 'unknown'}`,
        `- Project path: ${info.projectPath || 'not set'}`,
        ...(info.dockerService ? [`- Docker Compose service: ${info.dockerService}${info.dockerStopped ? ' (stopped)' : ''}`] : []),
        ...(info.containerWorkdir ? [`- Container workdir: ${info.containerWorkdir}`] : []),
        ...(info.dockerEnvKeys
            ? [
                  `- Docker .env variables: ${[info.dockerEnvKeys.modeKey, info.dockerEnvKeys.configKey, info.dockerEnvKeys.ideConfigKey || 'PHP_IDE_CONFIG'].filter(Boolean).join(', ')}`
              ]
            : []),
        ...(info.wslDistro ? [`- WSL distro: ${info.wslDistro}`] : []),
        `- Loaded php.ini: ${info.loadedIni || 'none'}`,
        `- Additional .ini scan dir: ${info.scanDir || 'none'}`,
        ...(info.fpmScanDir ? [`- PHP-FPM .ini scan dir: ${info.fpmScanDir}`] : []),
        `- Xdebug loaded: ${info.installed ? `yes (${info.xdebugVersion || 'installed'})` : 'no'}`,
        `- Current settings: effective_mode="${info.mode || 'off'}", env XDEBUG_MODE="${info.envXdebugMode || ''}", env PHP_IDE_CONFIG="${info.envPhpIdeConfig || ''}", idekey="${info.ideKey || 'default'}", client_host="${info.clientHost || 'default'}", client_port=${info.clientPort}, start_with_request="${info.startWithRequest || 'default'}"`,
        '',
        '### Target LaraDumps Configuration',
        '```ini',
        buildXdebugIniBlock({
            clientHost: info.expectedClientHost,
            clientPort: info.expectedClientPort,
            isDocker: info.kind === 'docker'
        }).trim(),
        '```',
        ...(info.kind === 'docker'
            ? [
                  '',
                  '### Target Docker `.env` Variables',
                  '```env',
                  `${info.dockerEnvKeys?.modeKey || 'XDEBUG_MODE'}=debug`,
                  `${info.dockerEnvKeys?.configKey || 'XDEBUG_CONFIG'}="client_host=${info.expectedClientHost} client_port=${info.expectedClientPort} idekey=PHPSTORM discover_client_host=1"`,
                  `${info.dockerEnvKeys?.ideConfigKey || 'PHP_IDE_CONFIG'}="serverName=${serverName}"`,
                  '```'
              ]
            : []),
        '',
        '### Wizard Steps',
        stepLines,
        ...(error ? ['', '### Error', '```', error.trim(), '```'] : []),
        ...(logs?.trim() ? ['', '### Command Output', '```', logs.trim().slice(-2000), '```'] : []),
        '',
        'Please give me the exact commands for my environment to install/enable Xdebug, apply the configuration above (including PHP_IDE_CONFIG and laradumps.yaml project.workdir if Docker), restart PHP/FPM/Herd/Docker if needed, and verify that Xdebug connects to LaraDumps on port ' +
            `${info.expectedClientPort}.`
    ].join('\n');
}

const PROBE_PHP_SCRIPT = [
    'echo "PHP_VERSION=" . PHP_VERSION . PHP_EOL;',
    'echo "PHP_BINARY=" . PHP_BINARY . PHP_EOL;',
    'echo "XDEBUG_EXT=" . (extension_loaded("xdebug") ? "1" : "0") . PHP_EOL;',
    'echo "XDEBUG_VERSION=" . (phpversion("xdebug") ?: "") . PHP_EOL;',
    'echo "MODE=" . (ini_get("xdebug.mode") ?: "") . PHP_EOL;',
    '$eff = function_exists("xdebug_info") ? implode(",", (array) xdebug_info("mode")) : (ini_get("xdebug.mode") ?: "");',
    'echo "EFFECTIVE_MODE=" . $eff . PHP_EOL;',
    'echo "ENV_XDEBUG_MODE=" . (getenv("XDEBUG_MODE") !== false ? getenv("XDEBUG_MODE") : "") . PHP_EOL;',
    'echo "ENV_XDEBUG_CONFIG=" . (getenv("XDEBUG_CONFIG") !== false ? getenv("XDEBUG_CONFIG") : "") . PHP_EOL;',
    'echo "ENV_PHP_IDE_CONFIG=" . (getenv("PHP_IDE_CONFIG") !== false ? getenv("PHP_IDE_CONFIG") : "") . PHP_EOL;',
    'echo "IDEKEY=" . (ini_get("xdebug.idekey") ?: "") . PHP_EOL;',
    'echo "CWD=" . (getcwd() ?: "") . PHP_EOL;',
    'echo "CLIENT_HOST=" . (ini_get("xdebug.client_host") ?: "") . PHP_EOL;',
    'echo "CLIENT_PORT=" . (ini_get("xdebug.client_port") ?: "9003") . PHP_EOL;',
    'echo "DISCOVER_CLIENT_HOST=" . (ini_get("xdebug.discover_client_host") ?: "") . PHP_EOL;',
    'echo "START_WITH_REQUEST=" . (ini_get("xdebug.start_with_request") ?: "") . PHP_EOL;',
    'echo "LOADED_INI=" . (php_ini_loaded_file() ?: "") . PHP_EOL;',
    '$scan = php_ini_scanned_files() ? dirname(trim(explode(",", php_ini_scanned_files())[0])) : "";',
    'echo "SCAN_DIR=" . $scan . PHP_EOL;',
    '$fpm = $scan ? str_replace("/cli/conf.d", "/fpm/conf.d", $scan) : "";',
    'echo "FPM_SCAN_DIR=" . ($fpm && $fpm !== $scan && is_dir($fpm) ? $fpm : "") . PHP_EOL;'
].join(' ');

function buildExecEnv(): NodeJS.ProcessEnv {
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

async function runCmd(
    bin: string,
    args: string[],
    opts: { cwd?: string; timeout?: number } = {}
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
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

function createDefaultRuntime(overrides?: Partial<XdebugRuntime>): XdebugRuntime {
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

async function detectDockerService(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'existsSync' | 'readFileSync' | 'runCmd'>
): Promise<{
    service: string;
    stopped: boolean;
    envKeys: { modeKey: string; configKey?: string } | null;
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

function detectWslDistro(projectPath: string, wslConfig: string | undefined, platform: NodeJS.Platform): string | null {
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

async function detectHerdPhp(
    projectPath: string,
    rt: Pick<XdebugRuntime, 'platform' | 'homedir' | 'existsSync' | 'runCmd'>
): Promise<string | null> {
    if (rt.platform === 'darwin') {
        const herdBin = path.join(rt.homedir(), 'Library/Application Support/Herd/bin');
        const herdCli = path.join(herdBin, 'herd');
        if (rt.existsSync(herdCli)) {
            const which = await rt.runCmd(herdCli, ['which-php'], { cwd: projectPath || undefined, timeout: 4000 });
            if (which.ok && which.stdout.trim() && rt.existsSync(which.stdout.trim())) {
                return which.stdout.trim();
            }
        }
        const herdPhp = path.join(herdBin, 'php');
        if (rt.existsSync(herdPhp)) return herdPhp;
    } else if (rt.platform === 'win32') {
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
        if (rt.existsSync(herdPhpBat)) return herdPhpBat;
    }
    return null;
}

async function execPhpInEnv(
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

export function envWithXdebugMode(envContent: string, modeKey: string, mode: 'debug' | 'off'): string | null {
    const current = new RegExp(`^\\s*${modeKey}\\s*=\\s*["']?([^"'\\s]*)`, 'm').exec(envContent)?.[1];
    return current === mode ? null : upsertEnvVars(envContent, { [modeKey]: mode });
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
    const next = envWithXdebugMode(rt.existsSync(envFile) ? rt.readFileSync(envFile, 'utf8') : '', docker.envKeys.modeKey, mode);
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

async function waitForDockerPhp(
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
    let dockerEnvKeys: { modeKey: string; configKey?: string } | null = null;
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
            const herdPhp = await detectHerdPhp(projectPath, rt);
            if (herdPhp) {
                kind = 'herd';
                label = 'Laravel Herd';
                phpBin = herdPhp;
            }
        }
    }

    let expectedClientHost = kind === 'docker' ? 'host.docker.internal' : '127.0.0.1';
    if (kind === 'wsl' && wslDistro) {
        const gw = await rt.runCmd(
            'wsl',
            ['-d', wslDistro, '--', 'sh', '-lc', "ip route show default 2>/dev/null | awk '{print $3; exit}'"],
            { timeout: 4000 }
        );
        const ip = gw.stdout.trim();
        if (gw.ok && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
            expectedClientHost = ip;
        }
    } else if (kind === 'docker' && dockerService && !dockerStopped && rt.platform === 'linux') {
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
        if (hostCheck.ok && resolved) {
            expectedClientHost = resolved;
        }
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

    let installedExtensionPath: string | undefined;
    let installedInDockerContainer = false;
    if (info.installed) {
        setStep('install', {
            status: 'skipped',
            detail: `Already installed (Xdebug ${info.xdebugVersion || '3.x'})`
        });
    } else {
        setStep('install', { status: 'running', detail: `Installing for ${info.label}…` });
        const majorMinor = info.phpVersion.split('.').slice(0, 2).join('.');
        const alpineVer = majorMinor.replace('.', '');

        if (info.kind === 'docker' && info.dockerService) {
            const cmd = [
                'if command -v docker-php-ext-enable >/dev/null 2>&1; then pecl install xdebug && docker-php-ext-enable xdebug;',
                `elif command -v apt-get >/dev/null 2>&1; then apt-get update && (apt-get install -y php${majorMinor}-xdebug || apt-get install -y php-xdebug);`,
                `elif command -v apk >/dev/null 2>&1; then apk add --no-cache php${alpineVer}-pecl-xdebug || apk add --no-cache php-pecl-xdebug;`,
                'else pecl install xdebug; fi'
            ].join(' ');
            const res = await rt.runCmd(
                'docker',
                ['compose', 'exec', '-T', '-u', 'root', info.dockerService, 'sh', '-lc', cmd],
                { cwd: projectPath || undefined, timeout: 150_000 }
            );
            logs.push(res.stdout, res.stderr);
            if (!res.ok) {
                return fail('install', `Failed to install Xdebug inside Docker service "${info.dockerService}".`, info);
            }
            installedInDockerContainer = true;
            setStep('install', { status: 'done', detail: `Installed inside container "${info.dockerService}"` });
        } else if (info.kind === 'wsl' && info.wslDistro) {
            const cmd = `apt-get update && (apt-get install -y php${majorMinor}-xdebug || apt-get install -y php-xdebug) || pecl install xdebug`;
            const res = await rt.runCmd('wsl', ['-d', info.wslDistro, '-u', 'root', '--', 'sh', '-lc', cmd], {
                timeout: 150_000
            });
            logs.push(res.stdout, res.stderr);
            if (!res.ok) {
                return fail('install', `Could not install Xdebug automatically in WSL (${info.wslDistro}).`, info);
            }
            setStep('install', { status: 'done', detail: `Installed in WSL (${info.wslDistro})` });
        } else if (info.kind === 'herd' && rt.platform === 'darwin') {
            const herdXdebugDir = path.join(rt.homedir(), 'Library/Application Support/Herd/bin/xdebug');
            const candidate = path.join(herdXdebugDir, `xdebug-${majorMinor.replace('.', '')}-arm64.so`);
            const candidateX64 = path.join(herdXdebugDir, `xdebug-${majorMinor.replace('.', '')}-x86_64.so`);
            const archFile = rt.arch === 'arm64' ? candidate : candidateX64;
            if (rt.existsSync(archFile)) {
                installedExtensionPath = archFile;
                setStep('install', { status: 'done', detail: `Found Herd bundled extension (${path.basename(archFile)})` });
            } else {
                const res = await rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
                logs.push(res.stdout, res.stderr);
                if (!res.ok) {
                    return fail(
                        'install',
                        `Could not locate Herd bundled Xdebug for PHP ${majorMinor} and pecl install failed.`,
                        info
                    );
                }
                setStep('install', { status: 'done', detail: 'Installed via PECL' });
            }
        } else if (rt.platform === 'win32') {
            const dllPath = findWindowsXdebugDll(info.phpBinaryPath, majorMinor, rt.homedir(), rt);
            if (dllPath) {
                installedExtensionPath = dllPath;
                setStep('install', { status: 'done', detail: `Found Xdebug DLL (${path.basename(dllPath)})` });
            } else {
                return fail(
                    'install',
                    `No php_xdebug.dll found in PHP/Herd ext folder for PHP ${info.phpVersion}. Use "Copy to AI" for the exact TS/NTS DLL download & php.ini steps.`,
                    info
                );
            }
        } else {
            let res = await rt.runCmd('pecl', ['install', 'xdebug'], { timeout: 120_000 });
            logs.push(res.stdout, res.stderr);
            if (!res.ok && rt.platform === 'darwin' && majorMinor) {
                res = await rt.runCmd('brew', ['install', `shivammathur/extensions/xdebug@${majorMinor}`], {
                    timeout: 120_000
                });
                logs.push(res.stdout, res.stderr);
            } else if (!res.ok && rt.platform === 'linux') {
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
                return fail(
                    'install',
                    rt.platform === 'linux'
                        ? 'Automatic installation requires root privileges (pecl / sudo). Use "Copy to AI" for the exact package command.'
                        : 'Automatic installation via PECL/Homebrew failed.',
                    info
                );
            }
            setStep('install', { status: 'done', detail: 'Installed Xdebug extension' });
        }
    }

    setStep('configure', { status: 'running', detail: `Applying xdebug.mode=debug & port ${expectedPort}…` });
    const iniBlock = buildXdebugIniBlock({
        clientHost: info.expectedClientHost,
        clientPort: expectedPort,
        zendExtension: installedExtensionPath,
        isDocker: info.kind === 'docker' || info.kind === 'wsl'
    });

    let updatedDockerEnvFile = false;

    const writeDockerIni = async (service: string, scanDirs: string[]) => {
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
    };

    if (info.kind === 'docker' && info.dockerService) {
        const details: string[] = [];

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
                const serverName = info.phpStormServerName || info.dockerService;
                updates[ideKey] = `serverName=${serverName}`;

                rt.writeFileSync(envFile, upsertEnvVars(currentEnv, updates), 'utf8');
                updatedDockerEnvFile = Boolean(info.dockerEnvKeys);
                details.push(`Updated .env (${Object.keys(updates).join(', ')})`);
            } catch (err: any) {
                logs.push(String(err?.message ?? err));
                return fail('configure', `Failed to update ${envFile}: ${err?.message ?? 'permission denied'}`, info);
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
        const res = await writeDockerIni(info.dockerService, scanDirs);
        logs.push(res.stdout, res.stderr);
        if (!res.ok) {
            return fail('configure', `Failed to write Xdebug .ini inside Docker service "${info.dockerService}".`, info);
        }
        details.push(`Wrote ${scanDirs.map((d) => `${d.replace(/\/$/, '')}/99-laradumps-xdebug.ini`).join(', ')}`);
        setStep('configure', { status: 'done', detail: details.join(' · ') });
    } else if (info.kind === 'wsl' && info.wslDistro) {
        const targets: string[] = [];
        if (info.scanDir) targets.push(`${info.scanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
        if (info.fpmScanDir) targets.push(`${info.fpmScanDir.replace(/\/$/, '')}/99-laradumps-xdebug.ini`);
        if (!targets.length && info.loadedIni) targets.push(info.loadedIni);
        if (!targets.length) {
            return fail('configure', 'Could not determine php.ini path in WSL.', info);
        }
        const b64 = Buffer.from(iniBlock, 'utf8').toString('base64');
        const writeCmd = targets
            .map((t) => `mkdir -p "$(dirname "${t}")" && echo "${b64}" | base64 -d > "${t}"`)
            .join(' && ');
        const res = await rt.runCmd('wsl', ['-d', info.wslDistro, '-u', 'root', '--', 'sh', '-lc', writeCmd], {
            timeout: 15_000
        });
        logs.push(res.stdout, res.stderr);
        if (!res.ok) {
            return fail('configure', `Failed writing ${targets.join(', ')} in WSL.`, info);
        }
        setStep('configure', { status: 'done', detail: `Wrote ${targets.join(', ')}` });
    } else {
        try {
            if (info.scanDir && rt.existsSync(info.scanDir)) {
                const targetFile = path.join(info.scanDir, '99-laradumps-xdebug.ini');
                rt.writeFileSync(targetFile, iniBlock, 'utf8');
                if (info.fpmScanDir && rt.existsSync(info.fpmScanDir)) {
                    rt.writeFileSync(path.join(info.fpmScanDir, '99-laradumps-xdebug.ini'), iniBlock, 'utf8');
                }
                setStep('configure', { status: 'done', detail: `Wrote ${targetFile}` });
            } else if (info.loadedIni && rt.existsSync(info.loadedIni)) {
                const current = rt.readFileSync(info.loadedIni, 'utf8');
                const updated = upsertManagedIniBlock(current, iniBlock);
                rt.writeFileSync(info.loadedIni, updated, 'utf8');
                setStep('configure', { status: 'done', detail: `Updated ${info.loadedIni}` });
            } else {
                return fail('configure', 'Could not locate a writable php.ini or conf.d directory.', info);
            }
        } catch (err: any) {
            if (rt.platform === 'linux' && info.scanDir) {
                const targets = [path.join(info.scanDir, '99-laradumps-xdebug.ini')];
                if (info.fpmScanDir) targets.push(path.join(info.fpmScanDir, '99-laradumps-xdebug.ini'));
                const b64 = Buffer.from(iniBlock, 'utf8').toString('base64');
                const sudoCmd = targets
                    .map((t) => `echo "${b64}" | base64 -d | sudo -n tee "${t}" >/dev/null`)
                    .join(' && ');
                const sudoRes = await rt.runCmd('sh', ['-lc', sudoCmd], { timeout: 10_000 });
                logs.push(sudoRes.stdout, sudoRes.stderr);
                if (sudoRes.ok) {
                    setStep('configure', { status: 'done', detail: `Wrote ${targets.join(', ')}` });
                } else {
                    logs.push(String(err?.message ?? err));
                    return fail(
                        'configure',
                        `Writing ${targets[0]} requires root privileges on Linux. Use "Copy to AI" for the exact sudo command.`,
                        info
                    );
                }
            } else {
                logs.push(String(err?.message ?? err));
                return fail('configure', `Failed to write PHP ini file: ${err?.message ?? 'permission denied'}`, info);
            }
        }
    }

    if (info.kind === 'docker' && info.dockerService) {
        const useRecreate = updatedDockerEnvFile && !installedInDockerContainer;
        const actionLabel = useRecreate
            ? `Recreating Docker service "${info.dockerService}" to apply .env…`
            : `Restarting Docker service "${info.dockerService}"…`;
        setStep('restart', { status: 'running', detail: actionLabel });

        const dockerArgs = useRecreate
            ? ['compose', 'up', '-d', '--force-recreate', '--no-deps', info.dockerService]
            : ['compose', 'restart', info.dockerService];
        const restartRes = await rt.runCmd('docker', dockerArgs, {
            cwd: projectPath || undefined,
            timeout: 60_000
        });
        logs.push(restartRes.stdout, restartRes.stderr);
        if (!restartRes.ok) {
            return fail('restart', `Failed to restart Docker service "${info.dockerService}".`, info);
        }

        const ready = await waitForDockerPhp(projectPath, info.dockerService, 15_000, rt);
        if (!ready) {
            return fail('restart', `Docker service "${info.dockerService}" did not come back ready in time.`, info);
        }

        if (useRecreate) {
            const scanDirs = [info.scanDir || '/usr/local/etc/php/conf.d'];
            if (info.fpmScanDir && !scanDirs.includes(info.fpmScanDir)) {
                scanDirs.push(info.fpmScanDir);
            }
            const reIni = await writeDockerIni(info.dockerService, scanDirs);
            logs.push(reIni.stdout, reIni.stderr);
        }

        setStep('restart', {
            status: 'done',
            detail: useRecreate
                ? `Recreated "${info.dockerService}" with updated .env`
                : `Restarted "${info.dockerService}"`
        });
    } else if (info.kind === 'herd') {
        const herdCli =
            rt.platform === 'darwin'
                ? path.join(rt.homedir(), 'Library/Application Support/Herd/bin/herd')
                : rt.platform === 'win32'
                  ? path.join(rt.homedir(), '.config', 'herd', 'bin', 'herd.bat')
                  : '';
        if (herdCli && rt.existsSync(herdCli)) {
            setStep('restart', { status: 'running', detail: 'Restarting Herd PHP services…' });
            const res = await rt.runCmd(herdCli, ['restart'], { cwd: projectPath || undefined, timeout: 25_000 });
            logs.push(res.stdout, res.stderr);
            setStep('restart', {
                status: res.ok ? 'done' : 'skipped',
                detail: res.ok ? 'Herd services restarted' : 'Herd restart skipped (CLI already updated)'
            });
        } else {
            setStep('restart', { status: 'skipped', detail: 'No restart required' });
        }
    } else if (info.kind === 'wsl' && info.wslDistro) {
        const majorMinor = info.phpVersion.split('.').slice(0, 2).join('.');
        setStep('restart', { status: 'running', detail: `Reloading PHP-FPM in WSL (${info.wslDistro})…` });
        const fpmCmd = `service php${majorMinor}-fpm restart 2>/dev/null || service php-fpm restart 2>/dev/null || systemctl restart php${majorMinor}-fpm 2>/dev/null || true`;
        await rt.runCmd('wsl', ['-d', info.wslDistro, '-u', 'root', '--', 'sh', '-lc', fpmCmd], { timeout: 10_000 });
        setStep('restart', { status: 'done', detail: `WSL (${info.wslDistro}) PHP reloaded` });
    } else if (rt.platform === 'linux') {
        const majorMinor = info.phpVersion.split('.').slice(0, 2).join('.');
        const fpmCmd = `sudo -n systemctl restart php${majorMinor}-fpm 2>/dev/null || sudo -n systemctl restart php-fpm 2>/dev/null || sudo -n service php${majorMinor}-fpm restart 2>/dev/null`;
        const res = await rt.runCmd('sh', ['-lc', fpmCmd], { timeout: 10_000 });
        setStep('restart', {
            status: res.ok ? 'done' : 'skipped',
            detail: res.ok ? 'Restarted Linux PHP-FPM service' : 'CLI updated (restart PHP-FPM manually if running)'
        });
    } else {
        setStep('restart', { status: 'skipped', detail: 'No container restart required' });
    }

    setStep('verify', { status: 'running', detail: 'Re-checking PHP runtime…' });
    info = await detectXdebugEnvironment(projectPath, { wslConfig: opts.wslConfig, expectedPort, runtime: rt });
    if (info.status !== 'ready') {
        return fail('verify', info.issues.join(' ') || 'Xdebug is still not active in PHP.', info);
    }
    setStep('verify', {
        status: 'done',
        detail: `Xdebug ${info.xdebugVersion || '3.x'} active (mode=${info.mode}, host=${info.clientHost || info.expectedClientHost}, port=${info.clientPort})`
    });

    setStep('connect', { status: 'running', detail: `Testing DBGp handshake on :${expectedPort}…` });
    if (opts.probeConnection) {
        const probePromise = opts.probeConnection(expectedPort);
        const triggerPromise = execPhpInEnv(
            info,
            [
                '-dxdebug.mode=debug',
                '-dxdebug.start_with_request=yes',
                `-dxdebug.client_host=${info.expectedClientHost}`,
                `-dxdebug.client_port=${expectedPort}`,
                '-r',
                'echo "ok";'
            ],
            8000,
            rt.runCmd
        );
        const [connected, triggerRes] = await Promise.all([probePromise, triggerPromise]);
        if (!triggerRes.ok) logs.push(triggerRes.stderr);
        if (!connected) {
            return fail(
                'connect',
                `Xdebug is configured in PHP, but the test connection to LaraDumps on port ${expectedPort} timed out. Check if another IDE (like PhpStorm) is listening on port ${expectedPort}.`,
                info
            );
        }
        setStep('connect', { status: 'done', detail: `Connected on :${expectedPort}` });
    } else {
        setStep('connect', { status: 'done', detail: `Ready to listen on :${expectedPort}` });
    }

    const joinedLogs = logs.join('\n').trim();
    return {
        ok: true,
        steps,
        logs: joinedLogs,
        info,
        aiPrompt: buildCopyToAiPrompt(info, steps, undefined, joinedLogs)
    };
}
