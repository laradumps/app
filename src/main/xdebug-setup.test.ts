import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as yaml from 'js-yaml';
import { baseName, joinOn } from './xdebug/runtime.ts';
import {
    buildCopyToAiPrompt,
    buildXdebugIniBlock,
    detectComposeXdebugEnvKeys,
    detectXdebugEnvironment,
    envWithXdebugMode,
    evaluateXdebugStatus,
    findWindowsXdebugDll,
    normalizeWslDistro,
    parsePhpProbeOutput,
    planXdebugSetup,
    rankDockerPhpServices,
    runXdebugAutoSetup,
    upsertEnvVars,
    upsertManagedIniBlock,
    type XdebugCommandResult,
    type XdebugEnvironmentInfo,
    type XdebugRuntime
} from './xdebug-setup.ts';

test('parsePhpProbeOutput parses installed Xdebug probe with effective mode, start_with_request=trigger, idekey and workdir', () => {
    const raw = [
        'PHP_VERSION=8.4.5',
        'XDEBUG_EXT=1',
        'XDEBUG_VERSION=3.5.3',
        'MODE=develop',
        'EFFECTIVE_MODE=debug',
        'ENV_XDEBUG_MODE=debug',
        'ENV_XDEBUG_CONFIG=client_host=host.docker.internal start_with_request=trigger idekey=PHPSTORM',
        'ENV_PHP_IDE_CONFIG=serverName=acme-shop.test',
        'IDEKEY=PHPSTORM',
        'CWD=/var/www/html',
        'CLIENT_HOST=host.docker.internal',
        'CLIENT_PORT=9003',
        'DISCOVER_CLIENT_HOST=1',
        'START_WITH_REQUEST=trigger',
        'LOADED_INI=/etc/php/8.4/cli/php.ini',
        'SCAN_DIR=/etc/php/8.4/cli/conf.d',
        'FPM_SCAN_DIR=/etc/php/8.4/fpm/conf.d'
    ].join('\n');

    const parsed = parsePhpProbeOutput(raw);
    assert.equal(parsed.phpVersion, '8.4.5');
    assert.equal(parsed.installed, true);
    assert.equal(parsed.xdebugVersion, '3.5.3');
    assert.equal(parsed.mode, 'debug');
    assert.equal(parsed.envXdebugMode, 'debug');
    assert.equal(parsed.envPhpIdeConfig, 'serverName=acme-shop.test');
    assert.equal(parsed.ideKey, 'PHPSTORM');
    assert.equal(parsed.containerWorkdir, '/var/www/html');
    assert.equal(parsed.discoverClientHost, true);
    assert.equal(parsed.fpmScanDir, '/etc/php/8.4/fpm/conf.d');

    const evalRes = evaluateXdebugStatus(parsed, 9003, { isDocker: true, expectedClientHost: 'host.docker.internal' });
    assert.equal(evalRes.status, 'ready');
    assert.deepEqual(evalRes.issues, []);

    const unset = evaluateXdebugStatus({ ...parsed, envXdebugConfig: '', startWithRequest: 'default' }, 9003, {
        isDocker: true,
        expectedClientHost: 'host.docker.internal'
    });
    assert.deepEqual(unset.issues, []);
});

test('evaluateXdebugStatus catches off/invalid XDEBUG_MODE env, start_with_request=yes, and wrong Docker host', () => {
    const parsed = parsePhpProbeOutput(
        [
            "Xdebug: [Config] Invalid mode 'on' set for 'XDEBUG_MODE' environment variable",
            'PHP_VERSION=8.4.5',
            'XDEBUG_EXT=1',
            'XDEBUG_VERSION=3.5.3',
            'MODE=develop',
            'EFFECTIVE_MODE=',
            'ENV_XDEBUG_MODE=on',
            'START_WITH_REQUEST=yes',
            'CLIENT_HOST=localhost',
            'CLIENT_PORT=9003'
        ].join('\n')
    );

    const res = evaluateXdebugStatus(parsed, 9003, { isDocker: true, expectedClientHost: 'host.docker.internal' });
    assert.equal(res.status, 'needs_config');
    assert.equal(res.issues.length, 3);
    assert.match(res.issues[0], /XDEBUG_MODE env is "on"/);
    assert.match(res.issues[1], /start_with_request is "yes".*needs "trigger"/);
    assert.match(res.issues[2], /host\.docker\.internal/);
});

test('rankDockerPhpServices finds custom Sail service beyond index 4 and extracts env keys', () => {
    const services = ['mailhog', 'meilisearch', 'minio', 'mysql', 'redis', 'acme-shop.test'];
    const compose = `
services:
  acme-shop.test:
    image: sail-8.4/app
    environment:
      LARAVEL_SAIL: 1
      XDEBUG_MODE: '\${SAIL_XDEBUG_MODE:-off}'
      XDEBUG_CONFIG: '\${SAIL_XDEBUG_CONFIG:-client_host=host.docker.internal}'
      PHP_IDE_CONFIG: '\${PHP_IDE_CONFIG:-serverName=acme-shop.test}'
  mysql:
    image: mysql:8.0
`;
    const ranked = rankDockerPhpServices(services, compose);
    assert.deepEqual(ranked, ['acme-shop.test']);

    const envKeys = detectComposeXdebugEnvKeys(compose);
    assert.deepEqual(envKeys, {
        modeKey: 'SAIL_XDEBUG_MODE',
        configKey: 'SAIL_XDEBUG_CONFIG',
        ideConfigKey: 'PHP_IDE_CONFIG'
    });
});

test('upsertEnvVars updates existing keys and appends missing keys cleanly', () => {
    const original = ['APP_NAME=Laravel', 'SAIL_XDEBUG_MODE=off', '#SAIL_XDEBUG_TRIGGER=0'].join('\n');

    const updated = upsertEnvVars(original, {
        SAIL_XDEBUG_MODE: 'debug',
        SAIL_XDEBUG_CONFIG: 'client_host=host.docker.internal client_port=9003 start_with_request=yes idekey=PHPSTORM',
        PHP_IDE_CONFIG: 'serverName=acme-shop.test'
    });

    assert.match(updated, /SAIL_XDEBUG_MODE=debug/);
    assert.match(updated, /SAIL_XDEBUG_CONFIG="client_host=host\.docker\.internal client_port=9003 start_with_request=yes idekey=PHPSTORM"/);
    assert.match(updated, /PHP_IDE_CONFIG=serverName=acme-shop\.test/);
    assert.match(updated, /#SAIL_XDEBUG_TRIGGER=0/);
});

test('upsertManagedIniBlock inserts start_with_request=trigger, idekey=PHPSTORM, and replaces cleanly', () => {
    const block1 = buildXdebugIniBlock({ clientHost: '127.0.0.1', clientPort: 9003 });
    const inserted = upsertManagedIniBlock('[PHP]\nmemory_limit=512M\n', block1);
    assert.match(inserted, /; >>> LaraDumps Xdebug/);
    assert.match(inserted, /xdebug\.start_with_request=trigger/);
    assert.match(inserted, /xdebug\.idekey=PHPSTORM/);
    assert.match(inserted, /xdebug\.client_port=9003/);

    const block2 = buildXdebugIniBlock({ clientHost: 'host.docker.internal', clientPort: 9004, isDocker: true });
    const replaced = upsertManagedIniBlock(inserted, block2);
    assert.equal(replaced.match(/; >>> LaraDumps Xdebug/g)?.length, 1);
    assert.match(replaced, /xdebug\.client_host=host\.docker\.internal/);
    assert.match(replaced, /xdebug\.discover_client_host=1/);
});

test('buildCopyToAiPrompt includes Docker service, .env keys, PHP_IDE_CONFIG, steps, and error', () => {
    const info: XdebugEnvironmentInfo = {
        kind: 'docker',
        label: 'Docker (acme-shop.test) · PHP 8.4.5',
        phpBin: 'php',
        phpVersion: '8.4.5',
        installed: false,
        xdebugVersion: null,
        mode: '',
        clientHost: '',
        clientPort: 9003,
        startWithRequest: '',
        loadedIni: '/etc/php/8.4/cli/php.ini',
        scanDir: '/etc/php/8.4/cli/conf.d',
        dockerService: 'acme-shop.test',
        containerWorkdir: '/var/www/html',
        phpStormServerName: 'acme-shop.test',
        dockerEnvKeys: { modeKey: 'SAIL_XDEBUG_MODE', configKey: 'SAIL_XDEBUG_CONFIG' },
        status: 'not_installed',
        issues: ['The Xdebug PHP extension is not installed or not loaded.'],
        expectedClientHost: 'host.docker.internal',
        expectedClientPort: 9003,
        projectPath: '/Users/dev/acme-shop',
        os: 'darwin'
    };

    const prompt = buildCopyToAiPrompt(
        info,
        [{ id: 'install', label: 'Installing Xdebug extension', status: 'error', detail: 'pecl failed' }],
        'pecl failed',
        'ERROR: phpize not found'
    );

    assert.match(prompt, /Docker Compose service: acme-shop\.test/);
    assert.match(prompt, /SAIL_XDEBUG_MODE=debug/);
    assert.match(prompt, /xdebug\.start_with_request=trigger/);
    assert.doesNotMatch(prompt, /start_with_request=yes/);
    assert.match(prompt, /PHP_IDE_CONFIG="serverName=acme-shop\.test"/);
    assert.match(prompt, /ERROR: phpize not found/);
});

test('normalizeWslDistro handles laradumps.yaml wsl+ prefix and UNC paths', () => {
    assert.equal(normalizeWslDistro('C:\\code\\app', 'wsl+Ubuntu/'), 'Ubuntu');
    assert.equal(normalizeWslDistro('\\\\wsl.localhost\\Ubuntu-24.04\\home\\dev\\app', ''), 'Ubuntu-24.04');
    assert.equal(normalizeWslDistro('\\\\wsl$\\Debian\\var\\www', ''), 'Debian');
    assert.equal(normalizeWslDistro('C:\\Users\\dev\\app', ''), null);
});

test('findWindowsXdebugDll discovers bundled DLL in PHP ext or Herd folder', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-win-xdebug-'));
    try {
        const herdExt = path.join(tmp, '.config', 'herd', 'bin', 'php84', 'ext');
        fs.mkdirSync(herdExt, { recursive: true });
        const dllFile = path.join(herdExt, 'php_xdebug-3.4.2-8.4-vs17-x86_64.dll');
        fs.writeFileSync(dllFile, '');

        const found = findWindowsXdebugDll(null, '8.4', tmp);
        assert.equal(found, dllFile);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('envWithXdebugMode switches the compose mode key and skips a no-op', () => {
    assert.equal(envWithXdebugMode('APP_ENV=local\nSAIL_XDEBUG_MODE=debug\n', 'SAIL_XDEBUG_MODE', 'off'), 'APP_ENV=local\nSAIL_XDEBUG_MODE=off\n');
    assert.equal(envWithXdebugMode('SAIL_XDEBUG_MODE="off"\n', 'SAIL_XDEBUG_MODE', 'off'), null);
    assert.equal(envWithXdebugMode('APP_ENV=local\n', 'SAIL_XDEBUG_MODE', 'debug'), 'APP_ENV=local\n\nSAIL_XDEBUG_MODE=debug\n');
});

test('evaluateXdebugStatus treats XDEBUG_MODE=off as ready when LaraDumps arms it on start', () => {
    const probe = parsePhpProbeOutput(
        [
            'PHP_VERSION=8.4.5',
            'XDEBUG_EXT=1',
            'XDEBUG_VERSION=3.5.3',
            'MODE=',
            'EFFECTIVE_MODE=',
            'ENV_XDEBUG_MODE=off',
            'ENV_XDEBUG_CONFIG=client_host=host.docker.internal',
            'CLIENT_PORT=9003'
        ].join('\n')
    );
    const opts = { isDocker: true, expectedClientHost: 'host.docker.internal' };

    assert.equal(evaluateXdebugStatus(probe, 9003, { ...opts, armedOnStart: true }).status, 'ready');
    assert.equal(evaluateXdebugStatus(probe, 9003, opts).status, 'needs_config');
});

type MockRuntimeOptions = {
    platform?: NodeJS.Platform;
    arch?: string;
    homedir?: string;
    files?: Record<string, string>;
    dirs?: Record<string, string[]>;
    writeErrorFor?: (filePath: string) => Error | null;
    onCommand: (bin: string, args: string[], callIndex: number) => XdebugCommandResult;
};

function createMockRuntime(opts: MockRuntimeOptions) {
    const files = new Map<string, string>(Object.entries(opts.files ?? {}));
    const dirs = new Map<string, string[]>(Object.entries(opts.dirs ?? {}));
    const commands: Array<{ bin: string; args: string[]; cwd?: string }> = [];
    const writes: Array<{ filePath: string; data: string }> = [];

    const runtime: Partial<XdebugRuntime> = {
        platform: opts.platform ?? 'darwin',
        arch: opts.arch ?? 'arm64',
        homedir: () => opts.homedir ?? '/Users/dev',
        existsSync: (filePath) => files.has(filePath) || dirs.has(filePath),
        readFileSync: (filePath) => {
            if (!files.has(filePath)) throw new Error(`ENOENT: ${filePath}`);
            return files.get(filePath)!;
        },
        writeFileSync: (filePath, data) => {
            const err = opts.writeErrorFor?.(filePath);
            if (err) throw err;
            files.set(filePath, data);
            writes.push({ filePath, data });
        },
        readdirSync: (dirPath) => {
            if (!dirs.has(dirPath)) throw new Error(`ENOENT: ${dirPath}`);
            return dirs.get(dirPath)!;
        },
        runCmd: async (bin, args, cmdOpts) => {
            commands.push({ bin, args, cwd: cmdOpts?.cwd });
            return opts.onCommand(bin, args, commands.length - 1);
        },
        sleep: async () => {}
    };

    return { runtime, files, writes, commands };
}

function probeOutput(overrides: Partial<Record<string, string>> = {}): string {
    const values: Record<string, string> = {
        PHP_VERSION: '8.4.5',
        PHP_BINARY: '/usr/local/bin/php',
        XDEBUG_EXT: '1',
        XDEBUG_VERSION: '3.5.3',
        MODE: 'debug',
        EFFECTIVE_MODE: 'debug',
        ENV_XDEBUG_MODE: '',
        ENV_XDEBUG_CONFIG: '',
        ENV_PHP_IDE_CONFIG: '',
        IDEKEY: 'PHPSTORM',
        CWD: '/Users/dev/project',
        CLIENT_HOST: '127.0.0.1',
        CLIENT_PORT: '9003',
        DISCOVER_CLIENT_HOST: '0',
        START_WITH_REQUEST: 'trigger',
        LOADED_INI: '/etc/php/php.ini',
        SCAN_DIR: '/etc/php/conf.d',
        FPM_SCAN_DIR: '',
        ...overrides
    };
    return Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n');
}

test('characterization: macOS Herd auto-setup finds bundled .so, writes ini, restarts Herd, and verifies', async () => {
    const herdBin = '/Users/dev/Library/Application Support/Herd/bin';
    const herdCli = `${herdBin}/herd`;
    const herdPhp = `${herdBin}/php`;
    const bundledSo = `${herdBin}/xdebug/xdebug-84-arm64.so`;
    const scanDir = '/Users/dev/Library/Application Support/Herd/config/php/84/conf.d';
    let installed = false;

    const mock = createMockRuntime({
        platform: 'darwin',
        arch: 'arm64',
        homedir: '/Users/dev',
        files: {
            [herdCli]: '',
            [herdPhp]: '',
            [bundledSo]: ''
        },
        dirs: {
            [scanDir]: []
        },
        onCommand: (bin, args) => {
            if (bin === herdCli && args[0] === 'which-php') return { ok: true, stdout: `${herdPhp}\n`, stderr: '' };
            if (bin === herdPhp && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: installed
                        ? probeOutput({ PHP_BINARY: herdPhp, SCAN_DIR: scanDir, LOADED_INI: `${scanDir}/../php.ini` })
                        : probeOutput({
                              PHP_BINARY: herdPhp,
                              XDEBUG_EXT: '0',
                              XDEBUG_VERSION: '',
                              MODE: '',
                              EFFECTIVE_MODE: '',
                              SCAN_DIR: scanDir,
                              LOADED_INI: `${scanDir}/../php.ini`
                          }),
                    stderr: ''
                };
            }
            if (bin === herdCli && args[0] === 'restart') return { ok: true, stdout: '', stderr: '' };
            if (bin === herdPhp && args.includes('echo "ok";')) return { ok: true, stdout: 'ok', stderr: '' };
            return { ok: false, stdout: '', stderr: 'unexpected' };
        }
    });

    const originalWrite = mock.runtime.writeFileSync!;
    mock.runtime.writeFileSync = (filePath, data, enc) => {
        originalWrite(filePath, data, enc);
        if (filePath.endsWith('99-laradumps-xdebug.ini')) installed = true;
    };

    const result = await runXdebugAutoSetup('/Users/dev/app', {
        expectedPort: 9003,
        probeConnection: async () => true,
        runtime: mock.runtime
    });

    assert.equal(result.ok, true);
    assert.deepEqual(
        result.steps.map((s) => [s.id, s.status]),
        [
            ['detect', 'done'],
            ['install', 'done'],
            ['configure', 'done'],
            ['restart', 'done'],
            ['verify', 'done'],
            ['connect', 'done']
        ]
    );
    assert.equal(result.steps[1].detail, 'Found Herd bundled extension (xdebug-84-arm64.so)');
    assert.equal(result.steps[3].detail, 'Herd services restarted');
    const writtenIni = mock.files.get(`${scanDir}/99-laradumps-xdebug.ini`) ?? '';
    assert.match(writtenIni, new RegExp(`zend_extension="${bundledSo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    assert.match(writtenIni, /xdebug\.mode=debug/);
    assert.match(writtenIni, /xdebug\.client_port=9003/);
});

test('characterization: macOS Homebrew falls back to brew install when pecl fails', async () => {
    const scanDir = '/opt/homebrew/etc/php/8.4/conf.d';
    let installed = false;

    const mock = createMockRuntime({
        platform: 'darwin',
        homedir: '/Users/dev',
        dirs: {
            [scanDir]: []
        },
        onCommand: (bin, args) => {
            if (bin === 'php' && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: installed
                        ? probeOutput({ SCAN_DIR: scanDir, LOADED_INI: '/opt/homebrew/etc/php/8.4/php.ini' })
                        : probeOutput({
                              XDEBUG_EXT: '0',
                              XDEBUG_VERSION: '',
                              MODE: '',
                              EFFECTIVE_MODE: '',
                              SCAN_DIR: scanDir,
                              LOADED_INI: '/opt/homebrew/etc/php/8.4/php.ini'
                          }),
                    stderr: ''
                };
            }
            if (bin === 'pecl') return { ok: false, stdout: '', stderr: 'pecl failed' };
            if (bin === 'brew' && args[0] === 'install' && args[1] === 'shivammathur/extensions/xdebug@8.4') {
                installed = true;
                return { ok: true, stdout: 'installed', stderr: '' };
            }
            if (bin === 'php' && args.includes('echo "ok";')) return { ok: true, stdout: 'ok', stderr: '' };
            return { ok: false, stdout: '', stderr: '' };
        }
    });

    const result = await runXdebugAutoSetup('/Users/dev/app', {
        probeConnection: async () => true,
        runtime: mock.runtime
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps[1].status, 'done');
    assert.equal(result.steps[1].detail, 'Installed Xdebug extension');
    assert.equal(result.steps[3].status, 'skipped');
    assert.ok(mock.commands.some((c) => c.bin === 'brew' && c.args[1] === 'shivammathur/extensions/xdebug@8.4'));
    assert.ok(mock.files.has(`${scanDir}/99-laradumps-xdebug.ini`));
});

test('characterization: Linux uses apt fallback, sudo tee on EACCES, and restarts PHP-FPM', async () => {
    const scanDir = '/etc/php/8.4/cli/conf.d';
    const fpmScanDir = '/etc/php/8.4/fpm/conf.d';
    let installed = false;
    let configured = false;

    const mock = createMockRuntime({
        platform: 'linux',
        homedir: '/home/dev',
        dirs: {
            [scanDir]: [],
            [fpmScanDir]: []
        },
        writeErrorFor: (filePath) => (filePath.startsWith('/etc/php/') ? Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }) : null),
        onCommand: (bin, args) => {
            if (bin === 'php' && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: configured
                        ? probeOutput({ SCAN_DIR: scanDir, FPM_SCAN_DIR: fpmScanDir, LOADED_INI: '/etc/php/8.4/cli/php.ini' })
                        : probeOutput({
                              XDEBUG_EXT: installed ? '1' : '0',
                              XDEBUG_VERSION: installed ? '3.5.3' : '',
                              MODE: '',
                              EFFECTIVE_MODE: '',
                              SCAN_DIR: scanDir,
                              FPM_SCAN_DIR: fpmScanDir,
                              LOADED_INI: '/etc/php/8.4/cli/php.ini'
                          }),
                    stderr: ''
                };
            }
            if (bin === 'pecl') return { ok: false, stdout: '', stderr: 'pecl failed' };
            if (bin === 'sh' && args[1]?.includes('apt-get')) {
                installed = true;
                return { ok: true, stdout: 'apt installed', stderr: '' };
            }
            if (bin === 'sh' && args[1]?.includes('sudo -n tee')) {
                configured = true;
                return { ok: true, stdout: '', stderr: '' };
            }
            if (bin === 'sh' && args[1]?.includes('systemctl restart')) {
                return { ok: true, stdout: '', stderr: '' };
            }
            if (bin === 'php' && args.includes('echo "ok";')) return { ok: true, stdout: 'ok', stderr: '' };
            return { ok: false, stdout: '', stderr: '' };
        }
    });

    const result = await runXdebugAutoSetup('/home/dev/app', {
        probeConnection: async () => true,
        runtime: mock.runtime
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps[2].status, 'done');
    assert.equal(result.steps[2].detail, `Wrote ${scanDir}/99-laradumps-xdebug.ini, ${fpmScanDir}/99-laradumps-xdebug.ini`);
    assert.equal(result.steps[3].status, 'done');
    assert.equal(result.steps[3].detail, 'Restarted Linux PHP-FPM service');
});

test('characterization: Linux configure fails with exact sudo message when sudo tee fails', async () => {
    const scanDir = '/etc/php/8.4/cli/conf.d';

    const mock = createMockRuntime({
        platform: 'linux',
        homedir: '/home/dev',
        dirs: {
            [scanDir]: []
        },
        writeErrorFor: () => new Error('EACCES: permission denied'),
        onCommand: (bin, args) => {
            if (bin === 'php' && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: probeOutput({
                        XDEBUG_EXT: '1',
                        MODE: 'off',
                        EFFECTIVE_MODE: 'off',
                        SCAN_DIR: scanDir,
                        LOADED_INI: '/etc/php/8.4/cli/php.ini'
                    }),
                    stderr: ''
                };
            }
            return { ok: false, stdout: '', stderr: 'sudo: a password is required' };
        }
    });

    const result = await runXdebugAutoSetup('/home/dev/app', {
        runtime: mock.runtime
    });

    assert.equal(result.ok, false);
    assert.equal(result.steps[2].status, 'error');
    assert.equal(
        result.error,
        `Writing ${scanDir}/99-laradumps-xdebug.ini requires root privileges on Linux. Use "Copy to AI" for the exact sudo command.`
    );
});

test('characterization: Windows finds bundled Xdebug DLL, updates loadedIni, and fails cleanly when DLL is missing', async () => {
    const loadedIni = '/win/php/php.ini';
    const homedir = '/win/Users/dev';
    const extDir = path.join(homedir, '.config', 'herd', 'bin', 'php84', 'ext');
    const dllName = 'php_xdebug-3.4.2-8.4-vs17-x86_64.dll';
    let installed = false;

    const mockFound = createMockRuntime({
        platform: 'win32',
        homedir,
        files: {
            [loadedIni]: '[PHP]\nmemory_limit=512M\n'
        },
        dirs: {
            [extDir]: [dllName]
        },
        onCommand: (bin, args) => {
            if (bin === 'php' && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: installed
                        ? probeOutput({ PHP_BINARY: '/win/php/php.exe', LOADED_INI: loadedIni, SCAN_DIR: '' })
                        : probeOutput({
                              PHP_BINARY: '/win/php/php.exe',
                              XDEBUG_EXT: '0',
                              XDEBUG_VERSION: '',
                              MODE: '',
                              EFFECTIVE_MODE: '',
                              LOADED_INI: loadedIni,
                              SCAN_DIR: ''
                          }),
                    stderr: ''
                };
            }
            if (bin === 'php' && args.includes('echo "ok";')) return { ok: true, stdout: 'ok', stderr: '' };
            return { ok: false, stdout: '', stderr: '' };
        }
    });

    const origWrite = mockFound.runtime.writeFileSync!;
    mockFound.runtime.writeFileSync = (p, data, enc) => {
        origWrite(p, data, enc);
        if (p === loadedIni) installed = true;
    };

    const okResult = await runXdebugAutoSetup('/win/code/app', {
        probeConnection: async () => true,
        runtime: mockFound.runtime
    });

    assert.equal(okResult.ok, true);
    assert.equal(okResult.steps[1].detail, `Found Xdebug DLL (${dllName})`);
    assert.equal(okResult.steps[2].detail, `Updated ${loadedIni}`);
    const iniContent = mockFound.files.get(loadedIni) ?? '';
    assert.match(iniContent, /zend_extension=".*php_xdebug-3\.4\.2-8\.4-vs17-x86_64\.dll"/);

    const mockMissing = createMockRuntime({
        platform: 'win32',
        homedir,
        files: { [loadedIni]: '[PHP]\n' },
        onCommand: () => ({
            ok: true,
            stdout: probeOutput({
                PHP_BINARY: '/win/php/php.exe',
                XDEBUG_EXT: '0',
                XDEBUG_VERSION: '',
                MODE: '',
                EFFECTIVE_MODE: '',
                LOADED_INI: loadedIni,
                SCAN_DIR: ''
            }),
            stderr: ''
        })
    });

    const missingResult = await runXdebugAutoSetup('/win/code/app', { runtime: mockMissing.runtime });
    assert.equal(missingResult.ok, false);
    assert.equal(missingResult.steps[1].status, 'error');
    assert.match(missingResult.error ?? '', /No php_xdebug\.dll found in PHP\/Herd ext folder for PHP 8\.4\.5/);
});

test('characterization: skips install when Xdebug is already active and fails cleanly when php.ini is unwritable', async () => {
    const loadedIni = '/opt/php/php.ini';
    let fixed = false;

    const okMock = createMockRuntime({
        platform: 'darwin',
        files: {
            [loadedIni]: '[PHP]\n'
        },
        onCommand: (bin, args) => {
            if (bin === 'php' && args[0] === '-r') {
                return {
                    ok: true,
                    stdout: fixed
                        ? probeOutput({ LOADED_INI: loadedIni, SCAN_DIR: '' })
                        : probeOutput({
                              XDEBUG_EXT: '1',
                              XDEBUG_VERSION: '3.5.3',
                              MODE: 'off',
                              EFFECTIVE_MODE: 'off',
                              LOADED_INI: loadedIni,
                              SCAN_DIR: ''
                          }),
                    stderr: ''
                };
            }
            if (bin === 'php' && args.includes('echo "ok";')) return { ok: true, stdout: 'ok', stderr: '' };
            return { ok: false, stdout: '', stderr: '' };
        }
    });
    const origWrite = okMock.runtime.writeFileSync!;
    okMock.runtime.writeFileSync = (p, data, enc) => {
        origWrite(p, data, enc);
        fixed = true;
    };

    const okRes = await runXdebugAutoSetup('/Users/dev/app', {
        probeConnection: async () => true,
        runtime: okMock.runtime
    });

    assert.equal(okRes.ok, true);
    assert.equal(okRes.steps[1].status, 'skipped');
    assert.equal(okRes.steps[1].detail, 'Already installed (Xdebug 3.5.3)');
    assert.equal(okRes.steps[2].detail, `Updated ${loadedIni}`);

    const errMock = createMockRuntime({
        platform: 'darwin',
        files: {
            [loadedIni]: '[PHP]\n'
        },
        writeErrorFor: () => new Error('EACCES: permission denied'),
        onCommand: () => ({
            ok: true,
            stdout: probeOutput({
                XDEBUG_EXT: '1',
                MODE: 'off',
                EFFECTIVE_MODE: 'off',
                LOADED_INI: loadedIni,
                SCAN_DIR: ''
            }),
            stderr: ''
        })
    });

    const errRes = await runXdebugAutoSetup('/Users/dev/app', { runtime: errMock.runtime });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.steps[2].status, 'error');
    assert.equal(errRes.error, 'Failed to write PHP ini file: EACCES: permission denied');
});

test('characterization: Docker Compose starts stopped service, updates .env and laradumps.yaml, recreates, and verifies', async () => {
    const projectPath = '/Users/dev/sail-app';
    const composePath = `${projectPath}/compose.yml`;
    const envPath = `${projectPath}/.env`;
    const yamlPath = `${projectPath}/laradumps.yaml`;
    let containerStarted = false;
    let iniWritten = false;

    const mock = createMockRuntime({
        platform: 'darwin',
        files: {
            [composePath]: [
                'services:',
                '  laravel.test:',
                '    image: sail-8.4/app',
                '    environment:',
                '      LARAVEL_SAIL: 1',
                "      XDEBUG_MODE: '${SAIL_XDEBUG_MODE:-off}'",
                "      XDEBUG_CONFIG: '${SAIL_XDEBUG_CONFIG:-client_host=host.docker.internal}'",
                "      PHP_IDE_CONFIG: '${PHP_IDE_CONFIG:-serverName=laravel.test}'"
            ].join('\n'),
            [envPath]: 'APP_URL=http://sail-app.test\nSAIL_XDEBUG_MODE=off\n',
            [yamlPath]: yaml.dump({ project: {} })
        },
        onCommand: (bin, args) => {
            if (bin !== 'docker') return { ok: false, stdout: '', stderr: '' };
            if (args[1] === 'ps') {
                return { ok: true, stdout: containerStarted ? 'laravel.test\n' : '', stderr: '' };
            }
            if (args[1] === 'config') return { ok: true, stdout: 'laravel.test\n', stderr: '' };
            if (args[1] === 'up' && args.includes('--force-recreate')) {
                return { ok: true, stdout: 'recreated', stderr: '' };
            }
            if (args[1] === 'up') {
                containerStarted = true;
                return { ok: true, stdout: 'started', stderr: '' };
            }
            if (args[1] === 'exec' && args.includes('-v')) {
                return { ok: containerStarted, stdout: 'PHP 8.4.5', stderr: '' };
            }
            if (args[1] === 'exec' && args.includes('-r')) {
                return {
                    ok: true,
                    stdout: iniWritten
                        ? probeOutput({
                              CLIENT_HOST: 'host.docker.internal',
                              DISCOVER_CLIENT_HOST: '1',
                              CWD: '/var/www/html',
                              SCAN_DIR: '/usr/local/etc/php/conf.d'
                          })
                        : probeOutput({
                              XDEBUG_EXT: '1',
                              MODE: 'off',
                              EFFECTIVE_MODE: 'off',
                              ENV_XDEBUG_MODE: 'off',
                              CLIENT_HOST: 'localhost',
                              CWD: '/var/www/html',
                              SCAN_DIR: '/usr/local/etc/php/conf.d'
                          }),
                    stderr: ''
                };
            }
            if (args[1] === 'exec' && args.some((a) => a.includes('99-laradumps-xdebug.ini'))) {
                iniWritten = true;
                return { ok: true, stdout: '', stderr: '' };
            }
            if (args[1] === 'exec' && args.includes('echo "ok";')) {
                return { ok: true, stdout: 'ok', stderr: '' };
            }
            return { ok: false, stdout: '', stderr: '' };
        }
    });

    const result = await runXdebugAutoSetup(projectPath, {
        probeConnection: async () => true,
        runtime: mock.runtime
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps[1].status, 'skipped');
    assert.equal(result.steps[3].detail, 'Recreated "laravel.test" with updated .env');
    assert.match(mock.files.get(envPath) ?? '', /SAIL_XDEBUG_MODE=debug/);
    assert.match(mock.files.get(envPath) ?? '', /PHP_IDE_CONFIG=serverName=sail-app\.test/);
    const updatedYaml = yaml.load(mock.files.get(yamlPath) ?? '') as { project: { workdir: string; path: string } };
    assert.equal(updatedYaml.project.workdir, '/var/www/html/');
    assert.equal(updatedYaml.project.path, `${projectPath}/`);
    assert.ok(mock.commands.some((c) => c.bin === 'docker' && c.args.includes('--force-recreate')));
});

test('planXdebugSetup returns planned actions without writing files or running commands', () => {
    const scanDir = '/opt/homebrew/etc/php/8.4/conf.d';
    const mock = createMockRuntime({
        platform: 'darwin',
        dirs: { [scanDir]: [] },
        writeErrorFor: () => {
            throw new Error('planXdebugSetup must not write files');
        },
        onCommand: () => {
            throw new Error('planXdebugSetup must not execute commands');
        }
    });

    const macPlan = planXdebugSetup(
        {
            kind: 'local',
            label: 'Local PHP · PHP 8.4.5',
            phpBin: 'php',
            phpVersion: '8.4.5',
            installed: false,
            xdebugVersion: null,
            mode: '',
            clientHost: '',
            clientPort: 9003,
            startWithRequest: '',
            loadedIni: '/opt/homebrew/etc/php/8.4/php.ini',
            scanDir,
            status: 'not_installed',
            issues: [],
            expectedClientHost: '127.0.0.1',
            expectedClientPort: 9003,
            projectPath: '/Users/dev/app',
            os: 'darwin'
        },
        { expectedPort: 9003, runtime: mock.runtime }
    );

    assert.equal(macPlan.installStrategy, 'macos-pecl-brew');
    assert.equal(macPlan.restartStrategy, 'none');
    assert.deepEqual(macPlan.targetFiles, [`${scanDir}/99-laradumps-xdebug.ini`]);
    assert.deepEqual(
        macPlan.actions.map((a) => a.kind),
        ['install', 'write-ini']
    );
    assert.equal(mock.writes.length, 0);
    assert.equal(mock.commands.length, 0);

    const dockerPlan = planXdebugSetup(
        {
            kind: 'docker',
            label: 'Docker (laravel.test) · PHP 8.4.5',
            phpBin: 'php',
            phpVersion: '8.4.5',
            installed: true,
            xdebugVersion: '3.5.3',
            mode: 'off',
            clientHost: 'localhost',
            clientPort: 9003,
            startWithRequest: 'default',
            loadedIni: '/usr/local/etc/php/php.ini',
            scanDir: '/usr/local/etc/php/conf.d',
            fpmScanDir: '/usr/local/etc/php/fpm/conf.d',
            containerWorkdir: '/var/www/html',
            dockerService: 'laravel.test',
            dockerEnvKeys: { modeKey: 'SAIL_XDEBUG_MODE' },
            status: 'needs_config',
            issues: [],
            expectedClientHost: 'host.docker.internal',
            expectedClientPort: 9003,
            projectPath: '/Users/dev/sail-app',
            os: 'linux'
        },
        {
            expectedPort: 9003,
            runtime: {
                ...mock.runtime,
                existsSync: (p) => p.endsWith('laradumps.yaml') || p.endsWith('.env')
            }
        }
    );

    assert.equal(dockerPlan.installStrategy, 'skip');
    assert.equal(dockerPlan.restartStrategy, 'docker');
    assert.deepEqual(
        dockerPlan.actions.map((a) => a.kind),
        ['update-env', 'update-yaml', 'write-ini', 'write-ini', 'restart']
    );
    assert.equal(mock.writes.length, 0);
    assert.equal(mock.commands.length, 0);
});

test('paths follow the system they point at, not the one running the app', () => {
    assert.equal(
        joinOn('/opt/homebrew/etc/php/8.4/conf.d', '99-laradumps-xdebug.ini'),
        '/opt/homebrew/etc/php/8.4/conf.d/99-laradumps-xdebug.ini'
    );
    assert.equal(joinOn('C:\\Users\\dev\\.config\\herd\\bin', 'xdebug'), 'C:\\Users\\dev\\.config\\herd\\bin\\xdebug');
    assert.equal(baseName('/Users/dev/Herd/bin/xdebug/xdebug-84-arm64.so'), 'xdebug-84-arm64.so');
    assert.equal(baseName('C:\\php\\ext\\php_xdebug.dll'), 'php_xdebug.dll');
});
