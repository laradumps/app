import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildCopyToAiPrompt,
    buildXdebugIniBlock,
    detectComposeXdebugEnvKeys,
    envWithXdebugMode,
    evaluateXdebugStatus,
    findWindowsXdebugDll,
    normalizeWslDistro,
    parsePhpProbeOutput,
    rankDockerPhpServices,
    upsertEnvVars,
    upsertManagedIniBlock,
    type XdebugEnvironmentInfo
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
