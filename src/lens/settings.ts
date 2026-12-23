export const SETTINGS_KEY = 'laradumps.lens.settings';
const SETTINGS_COOKIE = 'laradumps_lens_settings';
const COOKIE_MAX_BYTES = 3072;

const readCookie = (): string | null => {
    try {
        const raw = document.cookie.split('; ').find((c) => c.startsWith(`${SETTINGS_COOKIE}=`));
        return raw ? decodeURIComponent(raw.slice(SETTINGS_COOKIE.length + 1)) : null;
    } catch {
        return null;
    }
};

const writeCookie = (json: string) => {
    try {
        const value = encodeURIComponent(json);
        if (value.length <= COOKIE_MAX_BYTES)
            document.cookie = `${SETTINGS_COOKIE}=${value}; path=/; SameSite=Lax; max-age=31536000`;
    } catch {}
};

export const HIDEABLE_TABS = [
    'dumps',
    'logs',
    'queries',
    'jobs',
    'mail',
    'brain',
    'http',
    'livewire',
    'inertia',
    'cache',
    'artisan',
    'auth',
    'profiler'
] as const;
export type HideableTab = (typeof HIDEABLE_TABS)[number];

export const HIDEABLE_TAB_LABELS: Record<HideableTab, string> = {
    dumps: 'Dumps',
    queries: 'Queries',
    livewire: 'Livewire',
    inertia: 'Inertia',
    logs: 'Logs',
    jobs: 'Jobs',
    mail: 'Mail',
    brain: 'Brain',
    http: 'HTTP',
    cache: 'Cache',
    artisan: 'Artisan',
    auth: 'Auth',
    profiler: 'Profiler'
};

export const LENS_OBSERVERS = [
    { key: 'queries', label: 'Queries', description: 'SQL queries, N+1 & slow queries' },
    { key: 'livewire', label: 'Livewire', description: 'Component state & updates (reload page after turning on)' },
    {
        key: 'inertia',
        label: 'Inertia',
        description: 'Page visits, props & validation errors (reload page after turning on)'
    },
    { key: 'cache', label: 'Cache', description: 'Reads, hits, misses & writes' },
    { key: 'gate', label: 'Auth', description: 'Gate & policy authorization checks' },
    { key: 'commands', label: 'Artisan commands', description: 'Commands run & output' },
    { key: 'scheduled_commands', label: 'Scheduled tasks', description: 'Scheduled tasks & closures' },
    { key: 'eloquent', label: 'Models', description: 'Eloquent retrievals & mutations' },
    { key: 'events', label: 'Events', description: 'Application events dispatched' },
    { key: 'views', label: 'Views', description: 'Blade templates & components' },
    { key: 'notifications', label: 'Notifications', description: 'Sent notifications & broadcasts' },
    { key: 'request', label: 'Request', description: 'Route, middleware & headers' },
    {
        key: 'profiler',
        label: 'Profiler',
        description: 'Request timeline by type: app, controller, SQL, views, events'
    },
    { key: 'history', label: 'History', description: 'Keep past requests for a week to search and reopen' }
] as const;

export type LensObserverKey = (typeof LENS_OBSERVERS)[number]['key'];
export type LensObserversState = Partial<Record<LensObserverKey, boolean>>;

export interface LensStoreState {
    used_bytes: number;
    limit_mb: number;
    history_bytes: number;
}

export const STORE_LIMITS_MB = [10, 25, 50, 100, 250, 500];

export interface LensPluginState {
    id: string;
    label: string;
    description: string;
    official: boolean;
    package: string | null;
    detects: string[];
    installed: boolean;
    enabled: boolean;
    active: boolean;
    compatible: boolean;
    config_key: string;
    notice: string | null;
}

export type HiddenTabWithData = { id: HideableTab; label: string; count: number };

export function hiddenTabsWithCounts(
    hiddenTabs: readonly HideableTab[],
    counts: Partial<Record<HideableTab, number>>,
    exclude: HideableTab | null = null
): HiddenTabWithData[] {
    const out: HiddenTabWithData[] = [];
    for (const id of hiddenTabs) {
        if (id === exclude) continue;
        const count = Number(counts[id] ?? 0);
        if (count > 0) out.push({ id, label: HIDEABLE_TAB_LABELS[id], count });
    }
    return out;
}

export const THEME_KEY = 'laradumps.lens.theme';
export const THEME_MODES = ['system', 'dark', 'light', 'slate', 'warm', 'sixteen'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedPalette = Exclude<ThemeMode, 'system'>;

export function readThemeMode(): ThemeMode {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved !== 'system' && THEME_MODES.includes(saved as ThemeMode)) return saved as ThemeMode;
        if (saved === 'terminal') return 'dark';
        return 'system';
    } catch {
        return 'system';
    }
}

export function resolvePalette(mode: ThemeMode, osDark: boolean): ResolvedPalette {
    if (mode === 'system') return osDark ? 'dark' : 'light';
    return mode;
}

export function resolveColorScheme(palette: ResolvedPalette): 'dark' | 'light' {
    return palette === 'light' || palette === 'warm' ? 'light' : 'dark';
}

export type LensSettings = {
    hiddenTabs: HideableTab[];
    tabAlert: boolean;
    tabIcons: boolean;
    pillSummary: boolean;
    queryColors: boolean;
    pinnedTab: string | null;
    glass: number;
};

export const DEFAULT_SETTINGS: LensSettings = {
    hiddenTabs: [],
    tabAlert: true,
    tabIcons: true,
    pillSummary: false,
    queryColors: true,
    pinnedTab: null,
    glass: 0
};

export function readSettings(): LensSettings {
    try {
        const saved = JSON.parse(readCookie() || localStorage.getItem(SETTINGS_KEY) || '{}');
        return {
            hiddenTabs: Array.isArray(saved.hiddenTabs)
                ? saved.hiddenTabs.filter((tab: string) => (HIDEABLE_TABS as readonly string[]).includes(tab))
                : [],
            tabAlert: saved.tabAlert !== false,
            tabIcons: saved.tabIcons !== false,
            pillSummary: saved.pillSummary === true,
            queryColors: saved.queryColors !== false,
            pinnedTab:
                typeof saved.pinnedTab === 'string' && /^[\w:-]{1,80}$/.test(saved.pinnedTab) ? saved.pinnedTab : null,
            glass: Number.isFinite(saved.glass) ? Math.min(100, Math.max(0, Math.round(saved.glass))) : 0
        };
    } catch {
        return { ...DEFAULT_SETTINGS, hiddenTabs: [] };
    }
}

export function writeSettings(settings: LensSettings): void {
    try {
        const json = JSON.stringify(settings);
        writeCookie(json);
        localStorage.setItem(SETTINGS_KEY, json);
    } catch {}
}

export function observerSavedNotice(
    key: string,
    enabled: boolean,
    plugins: readonly { id: string; label: string }[]
): string {
    if (!enabled) return 'Saved to laradumps.yaml — takes effect on the next request.';
    if (key === 'livewire' || key === 'inertia')
        return `Saved to laradumps.yaml — reload the page to activate ${key === 'livewire' ? 'Livewire' : 'Inertia'} tracking.`;
    const plugin = plugins.find((entry) => entry.id === key);
    return plugin
        ? `Saved to laradumps.yaml — reload the page to see the ${plugin.label} tab.`
        : 'Saved to laradumps.yaml — takes effect on the next request.';
}
