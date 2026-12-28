// laradumps.yaml v1 (no `version` key) and v2 to v3: retired app observers move to `lens.observers.*`, the ones Lens records on its own
// are dropped, and the app observers move from the top-level `observers` to `app.observers` (`observers.in_testing` to `app.in_testing`).
// Copy of laradumps-core src/Actions/ConfigMigration.php: change both together. The app migrates on its own because it
// cannot count on PHP on the host (Sail, Docker, a VM).

type Yaml = Record<string, any>;

export const YAML_VERSION = 4;

export const APP_OBSERVER_DEFAULTS: Yaml = {
    dump: false,
    original_dump: true,
    jobs: false,
    mail: false,
    queries: false,
    brain: true,
    http: false,
    logs: { enabled: true },
    profiler: { enabled: false }
};

export function withAppObservers(doc: Yaml): Yaml {
    const current = valueAt(doc, 'app.observers');
    const missing = Object.keys(APP_OBSERVER_DEFAULTS).filter((key) => !isMap(current) || !(key in current));
    if (!missing.length) return doc;
    const out: Yaml = structuredClone(doc);
    const observers = section(out, 'app.observers');
    for (const key of missing) observers[key] = structuredClone(APP_OBSERVER_DEFAULTS[key]);
    return out;
}

/** Observers removed from the desktop app and moved under `lens.observers.*` (false by default, yaml-only). */
export const LENS_OBSERVERS = ['gate', 'cache', 'commands', 'scheduled_commands', 'livewire'] as const;

export const DROPPED_OBSERVERS = ['queries', 'slow_queries', 'http', 'brain'] as const;

const MOVES: [string, string][] = [
    ['app.primary_host', 'app.host'],
    ['app.secondary_host', 'app.fallback_host'],
    ['app.project_path', 'project.path'],
    ['app.workdir', 'project.workdir'],
    ['app.wsl_config', 'project.wsl'],
    ['app.separator', 'project.separator'],
    ['config.sleep', 'ui.sleep'],
    ['config.macos_auto_launch', 'ui.auto_launch'],
    ['config.grouped_dumps', 'ui.grouped_dumps'],
    ['config.color_in_screen', 'ui.color_in_screen'],
    ['observers.auto_invoke_app', 'ui.raise_app'],
    ['observers.enabled_in_testing', 'observers.in_testing'],
    ['code_snippet', 'ui.code_snippet']
];

// Observers whose settings had their own top-level section in v1; in v2 they live on the observer.
const WITH_SETTINGS = ['logs', 'profiler'];

const isMap = (value: unknown): value is Yaml => typeof value === 'object' && value !== null && !Array.isArray(value);

export const isLegacyYaml = (doc: unknown): boolean =>
    isMap(doc) && Object.keys(doc).length > 0 && doc.version === undefined;

export const isOutdatedYaml = (doc: unknown): boolean =>
    isMap(doc) && typeof doc.version === 'number' && doc.version < YAML_VERSION;

export const hasLegacyLensObservers = (doc: unknown): boolean =>
    isMap(doc) && isMap(doc.observers) && LENS_OBSERVERS.some((name) => name in doc.observers);

export const hasDroppedObservers = (doc: unknown): boolean =>
    isMap(doc) && isMap(doc.observers) && DROPPED_OBSERVERS.some((name) => name in doc.observers);

export const needsMigration = (doc: unknown): boolean =>
    isLegacyYaml(doc) ||
    isOutdatedYaml(doc) ||
    (isMap(doc) && 'observers' in doc) ||
    hasLegacyLensObservers(doc) ||
    hasDroppedObservers(doc);

/** An app observer (`app.observers.*`) is `name: true` or `name: { enabled: true, ...settings }`. */
export const isOn = (value: unknown): boolean => (isMap(value) ? value.enabled === true : value === true);

export const lensEnabled = (doc: unknown): boolean => !isMap(doc) || !isMap(doc.lens) || doc.lens.enabled !== false;

/** The value at a dotted path, undefined when any part is missing. */
export const valueAt = (doc: unknown, path: string): any =>
    path.split('.').reduce<any>((node, key) => (isMap(node) ? node[key] : undefined), doc);

/** The object at a dotted path, created on the way when missing. */
export const section = (doc: Yaml, path: string): Yaml =>
    path.split('.').reduce((node, key) => (isMap(node[key]) ? node[key] : (node[key] = {})), doc);

export function migrateYaml(doc: Yaml): Yaml {
    if (!needsMigration(doc)) return doc;
    const wasBelowV4 = isLegacyYaml(doc) || isOutdatedYaml(doc);
    const slowNode = doc.slow_queries ?? doc.observers?.slow_queries;
    const rawSlowMs = isMap(slowNode) ? slowNode.threshold_in_ms : null;
    const parsedSlowMs =
        typeof rawSlowMs === 'number'
            ? rawSlowMs
            : typeof rawSlowMs === 'string' && rawSlowMs.trim() !== ''
              ? Number(rawSlowMs)
              : NaN;
    const slowThreshold = Number.isFinite(parsedSlowMs) && parsedSlowMs > 0 ? Math.trunc(parsedSlowMs) : null;
    const out: Yaml = structuredClone(doc);

    if (isLegacyYaml(doc)) {
        for (const [from, to] of MOVES) {
            const keys = from.split('.');
            const last = keys.pop()!;
            const parent = keys.reduce<Yaml | undefined>(
                (node, key) => (isMap(node?.[key]) ? node[key] : undefined),
                out
            );
            if (!parent || !(last in parent)) continue;
            const target = to.split('.');
            const leaf = target.pop()!;
            section(out, target.join('.'))[leaf] = parent[last];
            delete parent[last];
        }

        for (const name of WITH_SETTINGS) {
            const settings = isMap(out[name]) ? out[name] : {};
            const toggle = out.observers?.[name];
            delete out[name];
            if (isMap(toggle) || (toggle === undefined && !Object.keys(settings).length)) continue;
            const { enabled: _, ...rest } = settings;
            section(out, 'observers')[name] = { enabled: Boolean(toggle), ...rest };
        }

        for (const name of DROPPED_OBSERVERS) delete out[name];

        if (isMap(out.config) && !Object.keys(out.config).length) delete out.config;
    }

    if (isMap(out.observers)) {
        for (const name of LENS_OBSERVERS) {
            if (!(name in out.observers)) continue;
            const value = out.observers[name];
            delete out.observers[name];
            const lensObservers = section(out, 'lens.observers');
            if (!(name in lensObservers)) {
                lensObservers[name] = isOn(value);
            }
        }

        for (const name of DROPPED_OBSERVERS) delete out.observers[name];

        if ('in_testing' in out.observers) {
            section(out, 'app').in_testing = out.observers.in_testing;
            delete out.observers.in_testing;
        }

        if (Object.keys(out.observers).length) {
            const app = section(out, 'app');
            app.observers = { ...out.observers, ...(isMap(app.observers) ? app.observers : {}) };
        }
    }

    delete out.observers;

    if (slowThreshold !== null) {
        const lens = section(out, 'lens');
        if (lens.slow_query_ms == null) {
            lens.slow_query_ms = slowThreshold;
        }
    }

    if (wasBelowV4) {
        section(out, 'app.observers').brain = true;
        section(out, 'lens.observers').livewire = true;
    }

    const first = ['version', 'app', 'project', 'ui'].filter((key) => key === 'version' || key in out);
    return Object.assign(Object.fromEntries(first.map((key) => [key, undefined])), out, { version: YAML_VERSION });
}

/** Merge values into a section; a bool for an observer kept as `{ enabled, ... }` flips `enabled` only. */
export function mergeSection(doc: Yaml, path: string, values: Yaml): Yaml {
    const node = section(doc, path);
    for (const [key, value] of Object.entries(values)) {
        if (isMap(node[key]) && typeof value === 'boolean') node[key].enabled = value;
        else node[key] = value;
    }
    return node;
}

export const withProjectPath = (data: Record<string, any>, path: string): Record<string, any> =>
    data.project?.path ? data : { ...data, project: { ...data.project, path } };
