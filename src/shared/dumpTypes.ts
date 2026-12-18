/**
 * Contract v5 type registry: every item type the app accepts, the screen it opens on when the client sends none,
 * and whether the generic field view shows its body. Adding a type: one entry here plus its body on the client
 * (laradumps-core `ItemPayload`); a dedicated component is only needed when the field view is not enough.
 */
export type DumpType = {
    /** Screen used when the item has no `ui.screen`. */
    screen?: string;
};

export const DUMP_TYPES: Record<string, DumpType> = {
    brain: { screen: 'brain' },
    clear: {},
    color: {},
    context: {},
    dump: {},
    dump_group: {},
    html: {},
    http: { screen: 'http' },
    json: {},
    jobs: { screen: 'jobs' },
    json_validate: {},
    label: {},
    log_application: { screen: 'logs' },
    mail: { screen: 'mail' },
    mailable: {},
    model: {},
    pause: {},
    profiler: { screen: 'profiler' },
    queries: { screen: 'queries' },
    query: {},
    screen: {},
    table: {},
    time_track: {},
    validate: {}
};

export const RETIRED_TYPES = ['cache', 'schedule', 'gate', 'command', 'livewire', 'lens_screen'];

export const BETA_TYPE_NAMES = ['log_application', 'jobs', 'time_track', 'validate', 'json_validate', 'mailable'];

const SHORT_TYPES: Record<string, string> = { log: 'log_application', job: 'jobs', time: 'time_track' };

export const fromWire = (type: string, body: unknown): string => {
    const kind = body && typeof body === 'object' ? (body as { kind?: unknown }).kind : undefined;
    if (type === 'check') return kind === 'json' ? 'json_validate' : 'validate';
    if (type === 'mail') return kind === 'mailable' ? 'mailable' : 'mail';
    return SHORT_TYPES[type] ?? type;
};

export const LENS_ONLY_TYPES: string[] = [];

export const RETIRED_OBSERVERS = [
    'cache',
    'scheduled_commands',
    'gate',
    'commands',
    'livewire',
    'slow_queries'
];

export const isDumpType = (type: unknown): type is string =>
    typeof type === 'string' && Object.hasOwn(DUMP_TYPES, type);

export const defaultScreen = (type: string): string => DUMP_TYPES[type]?.screen ?? 'home';
