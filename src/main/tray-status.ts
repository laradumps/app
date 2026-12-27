export type Tone = 'ok' | 'warn' | 'bad' | 'off';
export type StatusRow = { label: string; detail: string; tone: Tone };
export type StatusClickAction = 'reveal-dump' | 'toggle-lens' | 'reveal';
export type XdebugMode = 'off' | 'debug' | 'arming' | 'disarming' | 'failed';

const USER_DUMP_TYPES = ['dump', 'dump_group', 'html', 'json', 'json_validate', 'mailable', 'model', 'pause', 'query', 'table', 'time_track', 'trace', 'validate'];
const UPDATE_TYPES = ['clear', 'color', 'context', 'label', 'screen'];

export const isUserDump = (type: string): boolean => USER_DUMP_TYPES.includes(type);

export const passesHibernation = (type: string): boolean => isUserDump(type) || UPDATE_TYPES.includes(type);

export const trayCount = (count: number): string => (count <= 0 ? '' : count > 99 ? '99+' : String(count));

export type StatusInput = {
    listening: boolean;
    hibernating?: boolean;
    listenError?: string;
    paused?: boolean;
    lastDumpAt?: number;
    lens?: boolean;
    mcp: { enabled: boolean; running: boolean; port: number };
    xdebug: { listening: boolean; mode: XdebugMode };
    ssh: string | null;
};

export const ago = (ms: number): string => {
    const seconds = Math.max(0, Math.round(ms / 1000));
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.floor(hours / 24)} d ago`;
};

const appRow = (s: StatusInput, now: number): StatusRow => {
    if (!s.listening) {
        const detail = s.listenError === 'EADDRINUSE' ? 'not receiving · port 9191 in use' : 'not receiving';
        return { label: 'App', detail, tone: 'bad' };
    }
    const last = s.lastDumpAt ? `last dump ${ago(now - s.lastDumpAt)}` : 'no dumps yet';
    if (s.hibernating) return { label: 'App', detail: `hibernating, ds() only · ${last}`, tone: 'ok' };
    if (s.paused) return { label: 'App', detail: `paused · ${last}`, tone: 'warn' };
    return { label: 'App', detail: `receiving · ${last}`, tone: 'ok' };
};

const xdebugRow = ({ listening, mode }: StatusInput['xdebug']): StatusRow => {
    if (mode === 'failed') return { label: 'Xdebug', detail: 'could not change the container mode', tone: 'bad' };
    if (mode === 'arming') return { label: 'Xdebug', detail: 'arming · restarting php container', tone: 'warn' };
    if (mode === 'disarming') return { label: 'Xdebug', detail: 'turning off · restarting php container', tone: 'warn' };
    if (listening) return { label: 'Xdebug', detail: mode === 'debug' ? 'listening · container in debug mode' : 'listening', tone: 'ok' };
    return { label: 'Xdebug', detail: 'off', tone: 'off' };
};

const mcpRow = ({ enabled, running, port }: StatusInput['mcp']): StatusRow => {
    if (!enabled) return { label: 'MCP', detail: 'off', tone: 'off' };
    if (!running) return { label: 'MCP', detail: 'enabled but not running', tone: 'bad' };
    return { label: 'MCP', detail: `on · port ${port}`, tone: 'ok' };
};

export const statusClickAction = (label: string, hasLastDump: boolean, hasLens: boolean): StatusClickAction => {
    if (label === 'App' && hasLastDump) return 'reveal-dump';
    if (label === 'Lens' && hasLens) return 'toggle-lens';
    return 'reveal';
};

export function statusRows(s: StatusInput, now: number): StatusRow[] {
    return [
        appRow(s, now),
        s.lens === undefined
            ? { label: 'Lens', detail: 'no project open', tone: 'off' }
            : { label: 'Lens', detail: s.lens ? 'on' : 'off', tone: s.lens ? 'ok' : 'off' },
        mcpRow(s.mcp),
        xdebugRow(s.xdebug),
        { label: 'SSH tunnel', detail: s.ssh ? `${s.ssh} → 9191` : 'off', tone: s.ssh ? 'ok' : 'off' }
    ];
}
