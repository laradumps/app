/**
 * Contract v5 type registry: every item type the app accepts, the screen it opens on when the client sends none,
 * and whether the generic field view shows its body. Adding a type: one entry here plus its body on the client
 * (laradumps-core `ItemPayload`); a dedicated component is only needed when the field view is not enough.
 */
export type DumpType = {
    /** Screen used when the item has no `ui.screen`. */
    screen?: string;
    /** Body is a flat object shown as key/value rows (DumpFields.vue). */
    fields?: boolean;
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
    profiler: { screen: 'profiler' },
    queries: { screen: 'queries' },
    query: {},
    screen: {},
    table: {},
    time_track: {},
    validate: {}
};

export const RETIRED_TYPES = ['cache', 'schedule', 'gate', 'command', 'livewire', 'lens_screen'];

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

/** Key/value rows of a `fields` body, labels in Title Case (`exit_code` → `Exit code`); empty values are left out. */
export const fieldRows = (body: unknown): [string, unknown][] =>
    body && typeof body === 'object' && !Array.isArray(body)
        ? Object.entries(body as Record<string, unknown>)
              .filter(([, value]) => value !== null && value !== undefined && value !== '')
              .map(([key, value]) => [key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '), value])
        : [];

/** Types rendered by the generic field view; they need no handler of their own. */
export const FIELD_TYPES = Object.keys(DUMP_TYPES).filter((type) => DUMP_TYPES[type].fields);
