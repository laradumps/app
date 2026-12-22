import { isOn, valueAt } from '../../shared/laradumps-yaml.ts';

export type Runner = 'ddev' | 'sail' | 'php' | 'binary';

export interface LensPluginEntry {
    id: string;
    label: string;
    description: string;
    installed: boolean;
    enabled: boolean;
}

export const LENS_EXTRA_OBSERVERS = [
    'gate',
    'cache',
    'commands',
    'scheduled_commands',
    'eloquent',
    'events',
    'views',
    'notifications',
    'request'
] as const;

export interface CaptureChoices {
    captureAll: boolean | null;
    captureDumps: boolean;
    keepDumps: boolean;
}

export const captureFromConfig = (config: Record<string, unknown>): CaptureChoices => {
    const extras = LENS_EXTRA_OBSERVERS.map((name) => isOn(valueAt(config, `lens.observers.${name}`)));
    return {
        captureAll: extras.every(Boolean) ? true : extras.some(Boolean) ? null : false,
        captureDumps: isOn(valueAt(config, 'app.observers.dump')),
        keepDumps: valueAt(config, 'app.observers.original_dump') !== false
    };
};

export const shouldOnboard = (state: { projects: number; flag: string | null; seenDump: boolean }): boolean =>
    state.projects === 0 && !state.flag && !state.seenDump;

export const isWelcomeDump = (content: { type?: string; dump?: { dump?: unknown } | unknown }): boolean =>
    /Welcome (back )?to the LaraDumps!/.test(JSON.stringify(content ?? null));

export const pluginsToEnable = (list: LensPluginEntry[], picked: string[]): string[] =>
    list.filter((plugin) => (plugin.installed ? picked.includes(plugin.id) : plugin.enabled)).map(({ id }) => id);

export const pluginsChanged = (list: LensPluginEntry[], picked: string[]): boolean =>
    list.some((plugin) => plugin.installed && plugin.enabled !== picked.includes(plugin.id));

const ARTISAN: Partial<Record<Runner, string>> = { ddev: 'ddev artisan', sail: './vendor/bin/sail artisan' };

export const tinkerCommand = (runner: Runner): string =>
    `${ARTISAN[runner] ?? 'php artisan'} tinker --execute="ds('Hello');"`;
