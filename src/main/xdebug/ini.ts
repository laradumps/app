import fs from 'fs';
import { joinOn } from './runtime.ts';
import type { WizardStep, XdebugDetectStatus, XdebugEnvironmentInfo, XdebugRuntime } from './types.ts';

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

export const PROBE_PHP_SCRIPT = [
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

export function envWithXdebugMode(envContent: string, modeKey: string, mode: 'debug' | 'off'): string | null {
    const current = new RegExp(`^\\s*${modeKey}\\s*=\\s*["']?([^"'\\s]*)`, 'm').exec(envContent)?.[1];
    return current === mode ? null : upsertEnvVars(envContent, { [modeKey]: mode });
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
            const full = joinOn(projectPath, rel);
            if (!rt.existsSync(full)) continue;
            try {
                const xml = rt.readFileSync(full, 'utf8');
                const match = /<server\b[^>]*\bname="([^"]+)"/i.exec(xml);
                if (match?.[1]?.trim()) return match[1].trim();
            } catch {}
        }

        const envFile = joinOn(projectPath, '.env');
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
