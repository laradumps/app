import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as yaml from 'js-yaml';
import {
    APP_OBSERVER_DEFAULTS,
    isOn,
    lensEnabled,
    mergeSection,
    migrateYaml,
    needsMigration,
    valueAt,
    withAppObservers,
    withProjectPath
} from './laradumps-yaml.ts';

const legacy = {
    app: {
        dispatcher: 'curl',
        primary_host: '127.0.0.1',
        secondary_host: 'host.docker.internal',
        port: 9191,
        workdir: '/var/www/html/',
        project_path: '/Users/ana/shop/',
        wsl_config: 'wsl+Ubuntu/'
    },
    config: { sleep: 0, macos_auto_launch: true, grouped_dumps: false, color_in_screen: true },
    observers: { auto_invoke_app: true, enabled_in_testing: false, dump: true, queries: true, logs: false, mail: true },
    logs: { info: true, vendor: false },
    queries: { explain: true },
    slow_queries: { threshold_in_ms: 300 },
    profiler: { auto_middleware: false, capture: { app: true } },
    code_snippet: { above: 7, below: 3 },
    lens: { enabled: false },
    xdebug: { client_port: 9003 }
};

test('yaml v1 to v4: same result as laradumps-core ConfigMigration', () => {
    const v4 = migrateYaml(legacy);
    assert.deepEqual(Object.keys(v4), ['version', 'app', 'project', 'ui', 'lens', 'xdebug']);
    assert.deepEqual(v4, {
        version: 4,
        app: {
            dispatcher: 'curl',
            port: 9191,
            host: '127.0.0.1',
            fallback_host: 'host.docker.internal',
            in_testing: false,
            observers: {
                dump: true,
                mail: true,
                logs: { enabled: false, info: true, vendor: false },
                profiler: { enabled: false, auto_middleware: false, capture: { app: true } },
                brain: true
            }
        },
        project: { path: '/Users/ana/shop/', workdir: '/var/www/html/', wsl: 'wsl+Ubuntu/' },
        ui: {
            sleep: 0,
            auto_launch: true,
            grouped_dumps: false,
            color_in_screen: true,
            raise_app: true,
            code_snippet: { above: 7, below: 3 }
        },
        lens: { enabled: false, slow_query_ms: 300, observers: { livewire: true } },
        xdebug: { client_port: 9003 }
    });
    assert.equal(migrateYaml(v4), v4, 'v4 is left alone');
    assert.equal(legacy.app.primary_host, '127.0.0.1', 'input untouched');
});

test('yaml v2: drops the observers that only feed Lens and keeps jobs and mail as app observers, like laradumps-core', () => {
    const doc = {
        version: 2,
        observers: {
            queries: { enabled: true },
            jobs: true,
            mail: false,
            http: true,
            brain: true,
            slow_queries: true,
            logs: true
        }
    };
    assert.deepEqual(migrateYaml(doc), {
        version: 4,
        app: { observers: { jobs: true, mail: false, logs: true, brain: true } },
        lens: { observers: { livewire: true } }
    });
});

test('yaml v2 to v4: observers and in_testing move under app, keeping what app.observers already has, like laradumps-core', () => {
    const v2 = {
        version: 2,
        app: { host: '127.0.0.1', observers: { dump: false } },
        observers: { in_testing: true, dump: true, logs: { enabled: true, info: false } },
        lens: { enabled: true }
    };
    const v4 = migrateYaml(v2);
    assert.deepEqual(v4, {
        version: 4,
        app: {
            host: '127.0.0.1',
            observers: { dump: false, logs: { enabled: true, info: false }, brain: true },
            in_testing: true
        },
        lens: { enabled: true, observers: { livewire: true } }
    });
    assert.deepEqual(Object.keys(v4.app), ['host', 'observers', 'in_testing']);
    assert.equal(migrateYaml(v4), v4, 'v4 is left alone');
    assert.equal(valueAt(v4, 'app.observers.logs.enabled'), true);
    assert.equal(valueAt(v4, 'app.missing.logs'), undefined);
});

test('observer toggles: bool or { enabled }, a bool write keeps the settings', () => {
    assert.equal(isOn(true), true);
    assert.equal(isOn({ enabled: false, explain: true }), false);
    const doc: any = { observers: { queries: { enabled: false, explain: true }, mail: false } };
    mergeSection(doc, 'observers', { queries: true, mail: true });
    mergeSection(doc, 'observers.queries', { explain: false });
    assert.deepEqual(doc.observers, { queries: { enabled: true, explain: false }, mail: true });
});

test('lens toggle: defaults on, writes lens.enabled and keeps the rest of the file', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ld-lens-')), 'laradumps.yaml');
    fs.writeFileSync(file, 'version: 2\napp:\n  host: 127.0.0.1\nobservers:\n  queries: true\n');
    const read = () => yaml.load(fs.readFileSync(file, 'utf8')) as any;
    assert.equal(lensEnabled(read()), true);

    for (const enabled of [false, true]) {
        const doc = read();
        mergeSection(doc, 'lens', { enabled });
        fs.writeFileSync(file, yaml.dump(doc));
        assert.equal(lensEnabled(read()), enabled);
    }

    assert.deepEqual(read(), {
        version: 2,
        app: { host: '127.0.0.1' },
        observers: { queries: true },
        lens: { enabled: true }
    });
    assert.equal(lensEnabled({ lens: { enabled: false, ignore: [] } }), false);
});

test('yaml migration: moves gate, cache, commands and scheduled_commands from observers to lens.observers even on v2', () => {
    const v2 = {
        version: 2,
        app: { host: '127.0.0.1' },
        observers: { dump: true, gate: true, cache: false, commands: true, scheduled_commands: false },
        lens: { enabled: true, hosts: [] }
    };
    const migrated = migrateYaml(v2);
    assert.deepEqual(migrated.app.observers, { dump: true, brain: true });
    assert.deepEqual(migrated.lens.observers, {
        gate: true,
        cache: false,
        commands: true,
        scheduled_commands: false,
        livewire: true
    });
    assert.equal(migrateYaml(migrated), migrated, 'already migrated is a no-op');
});

test('yaml v3 to v4 flips explicit brain and livewire false to true while preserving v4 opt-outs', () => {
    const v3 = {
        version: 3,
        app: { observers: { dump: false, brain: false } },
        lens: { observers: { cache: false, livewire: false } }
    };
    const v4 = migrateYaml(v3);
    assert.equal(v4.version, 4);
    assert.equal(v4.app.observers.brain, true);
    assert.equal(v4.lens.observers.livewire, true);
    assert.equal(v4.lens.observers.cache, false);

    const optedOut = { version: 4, app: { observers: { brain: false } }, lens: { observers: { livewire: false } } };
    assert.equal(migrateYaml(optedOut), optedOut);
});

test('withAppObservers adds the app observers a file lacks and keeps the ones it has', () => {
    const doc = {
        version: 4,
        app: { observers: { logs: { enabled: false, info: true }, jobs: true } },
        lens: { enabled: true }
    };
    const filled = withAppObservers(doc);

    assert.deepEqual(filled.app.observers.logs, { enabled: false, info: true });
    assert.equal(filled.app.observers.jobs, true);
    assert.equal(filled.app.observers.mail, false);
    assert.equal(filled.app.observers.brain, true);
    assert.deepEqual(filled.app.observers.profiler, { enabled: false });
    assert.deepEqual(filled.lens, { enabled: true });
    assert.equal('mail' in doc.app.observers, false);
    assert.equal(withAppObservers(filled), filled);
    assert.deepEqual(withAppObservers({ version: 4 }).app.observers, APP_OBSERVER_DEFAULTS);
});

const BASE_YAML = new URL('../../../laradumps/src/Commands/laradumps-base.yaml', import.meta.url);

test(
    'APP_OBSERVER_DEFAULTS has every app observer of laradumps-base.yaml, on and off alike',
    { skip: !fs.existsSync(BASE_YAML) && 'laradumps package checkout not next to the app' },
    () => {
        const base = yaml.load(fs.readFileSync(BASE_YAML, 'utf8')) as Record<string, any>;
        const observers = base.app.observers as Record<string, unknown>;

        assert.deepEqual(Object.keys(APP_OBSERVER_DEFAULTS).sort(), Object.keys(observers).sort());
        for (const [key, value] of Object.entries(observers))
            assert.equal(isOn(APP_OBSERVER_DEFAULTS[key]), isOn(value), key);
    }
);

const YAML_FIXTURES_DIR = new URL('./contract/fixtures/yaml-migration/', import.meta.url);

test('yaml migration matches shared contract fixture pairs with laradumps-core', () => {
    const inputs = fs
        .readdirSync(YAML_FIXTURES_DIR)
        .filter((name) => name.endsWith('.input.yaml'))
        .sort();

    assert.ok(inputs.length > 0);

    for (const file of inputs) {
        const name = file.replace(/\.input\.yaml$/, '');
        const input = yaml.load(fs.readFileSync(new URL(file, YAML_FIXTURES_DIR), 'utf8')) as Record<string, any>;
        const expected = yaml.load(
            fs.readFileSync(new URL(`${name}.expected.yaml`, YAML_FIXTURES_DIR), 'utf8')
        ) as Record<string, any>;

        assert.deepEqual(migrateYaml(input), expected, `${name}: migrated result matches fixture`);
        assert.equal(needsMigration(expected), false, `${name}: expected fixture needs no further migration`);
        assert.equal(migrateYaml(expected), expected, `${name}: expected fixture is idempotent`);
    }
});

test('a project file without a path gets the folder it is in, and a set path stays', () => {
    const empty = { version: 4, project: { path: null, workdir: '/var/www/html/' } };
    assert.deepEqual(withProjectPath(empty, '/dev/shop/').project, { path: '/dev/shop/', workdir: '/var/www/html/' });
    assert.equal(withProjectPath({ version: 4 }, '/dev/shop/').project.path, '/dev/shop/');

    const set = { version: 4, project: { path: '/dev/other/' } };
    assert.equal(withProjectPath(set, '/dev/shop/'), set);
});
