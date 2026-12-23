import { ipcMain, type BrowserWindow } from 'electron';
import { contractEvents, frameToInternal } from '../shared/contract.ts';
import { RepeatMemory, localFingerprint } from '../shared/repeats.ts';
import express from 'express';
import { randomUUID } from 'crypto';
import type { Server } from 'http';
import { isAllowed, TOKEN_HEADER } from './server-auth';
import { applyLimit, slimForMcp } from './http-utils';
import { LOCK_ID, PauseLocks } from './pause-locks.ts';
import { readLensStore } from './lens-files.ts';
import { findLensRecord, lensDigest, lensRows, LENS_RECORD_ID } from '../shared/lens-mcp.ts';

const PORT = 9191;
const QUERY_TIMEOUT_MS = 5000;
const MAX_BUFFERED_DUMPS = 500;
const PROFILER_TOP_ENTRIES = 10;

export type DumpMessage = { type: string; content: any };
type QueryDown = { status: number; body: { error: string } };
type QueryResult = { down?: QueryDown; body?: any };

const dumpListeners: Array<(arg: DumpMessage) => void> = [];

let getWindow: () => BrowserWindow | null = () => null;
let rendererReady = false;
let readyBeforeBind = false;
let server: Server | null = null;
let listenError = '';
let onDump: (arg: DumpMessage) => void = () => {};
let onListenError: (err: NodeJS.ErrnoException) => void = () => {};
let serverToken: () => string = () => '';
let lastRejectNotice = 0;
let lastLegacyNotice = 0;
let lastOutdatedNotice = 0;

const queue: DumpMessage[] = [];
const repeats = new RepeatMemory();
const pauseLocks = new PauseLocks();

const enqueue = (item: DumpMessage) => {
    queue.push(item);
    if (queue.length > MAX_BUFFERED_DUMPS) queue.splice(0, queue.length - MAX_BUFFERED_DUMPS);
};

const windowReady = () => {
    if (!rendererReady) return false;
    const win = getWindow();
    return !!win && !win.isDestroyed();
};

const deliver = (item: DumpMessage) => {
    if (!windowReady()) {
        enqueue(item);
        return;
    }
    onDump(item);
};

const flushQueue = () => {
    if (!windowReady() || queue.length === 0) return;
    const pending = queue.splice(0, queue.length);
    for (const item of pending) onDump(item);
};

export const onDumpReceived = (listener: (arg: DumpMessage) => void) => {
    dumpListeners.push(listener);
};

export const bindHttpWindow = (fn: () => BrowserWindow | null) => {
    getWindow = fn;
    if (readyBeforeBind) setRendererReady(true);
};

export const setRendererReady = (ready: boolean) => {
    rendererReady = ready;
    if (ready) flushQueue();
};

const notifyDump = (arg: DumpMessage) => {
    for (const listener of dumpListeners) listener(arg);
};

/** Same path as `POST /api/dumps`: live listeners and the renderer. */
export function ingestDump(body: Record<string, any> | null | undefined, at?: Date): void {
    if (!body || typeof body.type !== 'string' || body.type === '') return;

    body.date_time = at ?? new Date();
    if (body.fp) repeats.remember(body);
    else {
        const fp = localFingerprint(body);
        if (fp) body.fp = fp;
    }
    const arg: DumpMessage = { type: body.type, content: body };
    notifyDump(arg);

    deliver(arg);
}

const queryRenderer = (kind: string, params: Record<string, unknown> = {}): Promise<QueryResult> => {
    const win = getWindow();
    if (!rendererReady || !win || win.isDestroyed()) {
        return Promise.resolve({ down: { status: 503, body: { error: 'renderer_unavailable' } } });
    }

    return new Promise((resolve) => {
        const id = randomUUID();
        const channel = `mcp.query.reply:${id}`;
        const timer = setTimeout(() => {
            ipcMain.removeAllListeners(channel);
            resolve({ down: { status: 504, body: { error: 'timeout' } } });
        }, QUERY_TIMEOUT_MS);

        ipcMain.once(channel, (_event, body) => {
            clearTimeout(timer);
            resolve({ body });
        });

        win.webContents.send('mcp.query', { id, kind, params });
    });
};

const sendDown = (res, result: QueryResult) => {
    if (!result.down) return false;
    res.status(result.down.status).send(result.down.body);
    return true;
};

const limitOf = (body) => ({ mcp_limit_payload_objects: body?.limit });

const buildProfiler = (profiles, query) => {
    const routeFilter = (query.route || '').toString().toLowerCase().trim();
    const minTotalMs = parseFloat(query.min_total_ms) || 0;
    const limit = parseInt(query.limit, 10) || profiles.length;

    const matched = profiles
        .filter((profile) => {
            if (routeFilter && !(profile.label || '').toLowerCase().includes(routeFilter)) return false;
            if (minTotalMs > 0 && (profile.total_duration_ms || 0) < minTotalMs) return false;
            return true;
        })
        .sort((a, b) => (b.total_duration_ms || 0) - (a.total_duration_ms || 0));

    const slimmed = matched.slice(0, limit).map((profile) => {
        const entries = (profile.entries || []).filter((entry) => entry.duration_ms != null);

        const sources = {};
        for (const entry of entries) {
            const source = entry.metadata?.source || 'otel';
            sources[source] = (sources[source] || 0) + 1;
        }

        const selfMs = (entry) => entry.self_duration_ms ?? entry.duration_ms;

        const slowest = [...entries]
            .sort((a, b) => selfMs(b) - selfMs(a))
            .slice(0, PROFILER_TOP_ENTRIES)
            .map((entry) => ({
                type: entry.type,
                name: entry.name,
                start_ms: entry.start_ms,
                duration_ms: entry.duration_ms,
                self_duration_ms: entry.self_duration_ms ?? null,
                source: entry.metadata?.source || 'otel',
                origin: entry.origin
                    ? `${entry.origin.class ? entry.origin.class + '::' : ''}${entry.origin.method || ''} ${entry.origin.file || ''}:${entry.origin.line || ''}`
                    : null
            }));

        return {
            id: profile.id,
            label: profile.label,
            date_time: profile.date_time,
            total_duration_ms: profile.total_duration_ms,
            by_type: profile.summary?.by_type || {},
            by_source: sources,
            slowest_entries: slowest
        };
    });

    return {
        count: matched.length,
        applied_filters: {
            route: query.route || null,
            min_total_ms: minTotalMs
        },
        profiles: slimmed
    };
};

const app = express();

const notifyRejected = (remote: string) => {
    if (Date.now() - lastRejectNotice < 60_000) return;
    lastRejectNotice = Date.now();
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('server.rejected', { ip: remote });
};

// Token gate and CORS for every route (src/main/server-auth.ts).
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        res.vary('Origin');
        res.set('Access-Control-Allow-Origin', origin);
    }

    // A preflight carries no token and changes nothing: answer it, the real request is checked below.
    if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.set('Access-Control-Allow-Headers', `Content-Type, ${TOKEN_HEADER}`);
        return res.sendStatus(204);
    }

    const remote = req.socket.remoteAddress ?? '';
    const header = req.headers[TOKEN_HEADER];
    if (isAllowed({ remote, origin, token: serverToken(), header: typeof header === 'string' ? header : undefined })) {
        return next();
    }

    res.removeHeader('Access-Control-Allow-Origin');
    notifyRejected(remote);
    res.status(401).send({ error: 'token' });
});

const isLocalApiCall = (req) =>
    !req.headers.origin &&
    [`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`].includes(req.headers.host) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

app.use('/api/mcp', (req, res, next) => {
    if (isLocalApiCall(req)) return next();
    res.status(403).send({ error: 'Forbidden' });
});

app.use(express.json({ limit: '50mb' }));

app.use((err, req, res, _next) => {
    console.error('[HTTP Server Error]', err);
    if (!res.headersSent) {
        res.status(500).send({
            error: err?.message || 'Internal server error',
            stack: process.env.NODE_ENV === 'development' ? err?.stack : undefined
        });
    }
});

// Contract v4 is not supported: the dump is dropped and the user is told, at most once a minute, to update the package.
// 426 keeps a v4 client from counting the dump as delivered.
app.post('/api/dumps', (_req, res) => {
    if (Date.now() - lastLegacyNotice >= 60_000) {
        lastLegacyNotice = Date.now();
        const win = getWindow();
        if (win && !win.isDestroyed()) win.webContents.send('server.legacy-client', {});
    }
    return res.status(426).send({ error: 'LaraDumps app 5 needs laradumps/laradumps 5 or later' });
});

contractEvents.addEventListener('outdated', () => {
    if (Date.now() - lastOutdatedNotice < 60_000) return;
    lastOutdatedNotice = Date.now();
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('server.outdated-package', {});
});

// Contract v5 (src/shared/contract.ts): one frame, many items.
app.post('/v5/ingest', (req, res) => {
    const { messages, errors } = frameToInternal(req.body);
    if (errors.some((error) => error.index === -1)) return res.status(422).send({ accepted: 0, errors });

    const missing: string[] = [];
    for (const message of messages) {
        // ds()->pause(): hold the lock before the card shows, so the first poll already finds it.
        if (message.type === 'pause') pauseLocks.add(message.pause?.lock, message.pause?.timeout);
        if (message.type !== 'repeat') {
            ingestDump(message);
            continue;
        }
        const full = repeats.resolve(message);
        if (full) ingestDump(full);
        else missing.push(message.repeat.fp);
    }
    return res
        .status(errors.length ? 422 : 200)
        .send({ accepted: messages.length, errors, repeat: true, ...(missing.length ? { missing } : {}) });
});

// ds()->pause() polls this until the user presses Continue or the pause times out.
app.get('/v5/locks/:id', (req, res) => {
    const id = String(req.params.id);
    if (!LOCK_ID.test(id)) return res.status(400).send({ error: 'Invalid lock id' });
    res.send({ active: pauseLocks.isActive(id) });
});

ipcMain.handle('pause.continue', (_event, args: { lock?: unknown; all?: unknown }) => {
    if (args?.all === true) return { released: pauseLocks.releaseAll() };
    return { released: pauseLocks.release(args?.lock) ? 1 : 0 };
});

ipcMain.handle('pause.state', (_event, args: { lock?: unknown }) => ({
    active: typeof args?.lock === 'string' && pauseLocks.isActive(args.lock)
}));

app.use((req, res, next) => {
    console.log(`[HTTP Server] ${req.method} ${req.path}`);
    next();
});

const readList = async (res, kind: string, label: string, errorMessage: string, slim: boolean) => {
    try {
        const result = await queryRenderer(kind);
        if (sendDown(res, result)) return;
        if (result.body?.error) return res.status(503).send({ error: errorMessage });
        const data = applyLimit(result.body?.data, limitOf(result.body));
        res.send(slim ? slimForMcp(data) : data);
    } catch (e) {
        console.error(label, e);
        res.status(503).send({ error: errorMessage });
    }
};

app.get('/api/mcp/health', async (req, res) => {
    try {
        const result = await queryRenderer('health');
        if (sendDown(res, result)) return;
        res.send({
            status: 'ok',
            timestamp: new Date().toISOString(),
            store_initialized: !!result.body?.store_initialized
        });
    } catch (e) {
        console.error('[MCP Health Check Error]', e);
        res.status(500).send({
            status: 'error',
            error: e.toString(),
            timestamp: new Date().toISOString()
        });
    }
});

const LIST_ERROR = 'Store not initialized or error retrieving';
app.get('/api/mcp/logs', (req, res) => readList(res, 'logs', '[MCP Logs Error]', `${LIST_ERROR} logs`, true));
app.get('/api/mcp/dumps', (req, res) => readList(res, 'dumps', '[MCP Dumps Error]', `${LIST_ERROR} dumps`, true));

app.get('/api/mcp/project-info', async (req, res) => {
    try {
        const result = await queryRenderer('project-info');
        if (sendDown(res, result)) return;
        if (result.body?.disabled) return res.status(503).send({ error: 'MCP is turned off in LaraDumps settings' });
        if (!result.body?.data) return res.status(404).send({ error: 'No project is selected in LaraDumps' });
        res.send(result.body.data);
    } catch (e) {
        console.error('[MCP Project Info Error]', e);
        res.status(503).send({ error: e.toString() });
    }
});

app.get('/api/mcp/profiler', async (req, res) => {
    try {
        const result = await queryRenderer('profiler');
        if (sendDown(res, result)) return;
        const profiles = Array.isArray(result.body?.data) ? result.body.data : [];
        res.send(buildProfiler(profiles, req.query));
    } catch (e) {
        console.error('[MCP Profiler Error]', e);
        res.status(503).send({ error: 'Store not initialized or error retrieving profiler data' });
    }
});

app.get('/api/mcp/search', async (req, res) => {
    try {
        const q = req.query.q;
        if (!q) return res.send([]);
        const result = await queryRenderer('search', { q: String(q) });
        if (sendDown(res, result)) return;
        res.send(slimForMcp(applyLimit(result.body?.data, limitOf(result.body))));
    } catch (e) {
        console.error('[MCP Search] Error', e);
        res.status(500).send({ error: e.toString() });
    }
});

const runAction = async (res, kind: string, params: Record<string, unknown>, disabledError: string) => {
    try {
        const result = await queryRenderer(kind, params);
        if (sendDown(res, result)) return;
        if (result.body?.error) return res.status(500).send({ error: result.body.error });
        if (result.body?.disabled) return res.status(503).send({ error: disabledError });
        const status = result.body?.httpStatus || 200;
        res.status(status).send(result.body?.data ?? { status: 'success' });
    } catch (e) {
        res.status(500).send({ error: e.toString() });
    }
};

app.post('/api/mcp/clear-logs', (req, res) => runAction(res, 'action:clear-logs', {}, 'Store not initialized'));
app.post('/api/mcp/clear-dumps', (req, res) =>
    runAction(res, 'action:clear-dumps', {}, 'Store or clearAll not initialized')
);
app.post('/api/mcp/toggle-env', (req, res) =>
    runAction(res, 'action:toggle-env', { env: req.body?.env, action: req.body?.action }, 'Store not initialized')
);

// Lens: the requests the Laravel package recorded, read from the selected project's store on disk.
const LENS_EMPTY =
    'Lens has no requests for this project. It records while APP_DEBUG=true and keeps each page 10 minutes after its last request.';

const lensRecords = async (res) => {
    const result = await queryRenderer('project-info');
    if (sendDown(res, result)) return null;
    if (result.body?.disabled) {
        res.status(503).send({ error: 'MCP is turned off in LaraDumps settings' });
        return null;
    }
    const projectPath = result.body?.data?.path;
    if (typeof projectPath !== 'string' || projectPath === '') {
        res.status(404).send({ error: 'No project is selected in LaraDumps' });
        return null;
    }
    const read = readLensStore(projectPath);
    if (!read.exists || read.records.length === 0) {
        res.status(404).send({ error: LENS_EMPTY, store: read.dir });
        return null;
    }
    return { projectPath, records: read.records };
};

app.get('/api/mcp/lens/requests', async (req, res) => {
    try {
        const store = await lensRecords(res);
        if (!store) return;
        const rows = lensRows(store.records, {
            issues: req.query.issues === 'true' || req.query.issues === '1',
            route: typeof req.query.route === 'string' ? req.query.route.slice(0, 200) : undefined,
            kind: typeof req.query.kind === 'string' ? req.query.kind.slice(0, 20) : undefined,
            limit: parseInt(String(req.query.limit ?? ''), 10) || undefined
        });
        res.send({ total: store.records.length, rows });
    } catch (e) {
        console.error('[MCP Lens Error]', e);
        res.status(500).send({ error: String(e) });
    }
});

app.get('/api/mcp/lens/requests/:id', async (req, res) => {
    try {
        const id = String(req.params.id);
        if (id !== 'latest' && !LENS_RECORD_ID.test(id)) return res.status(400).send({ error: 'Invalid request id' });
        const store = await lensRecords(res);
        if (!store) return;
        const record = findLensRecord(store.records, id);
        if (!record) {
            return res.status(404).send({
                error: `No request ${id}. Lens keeps each page 10 minutes after its last request: list them with lens_requests.`
            });
        }
        res.send({ id: record.id, markdown: lensDigest(record, { bases: [store.projectPath] }) });
    } catch (e) {
        console.error('[MCP Lens Error]', e);
        res.status(500).send({ error: String(e) });
    }
});

ipcMain.on('renderer:ready', (event) => {
    const win = getWindow();
    if (!win) {
        readyBeforeBind = true;
        return;
    }
    if (event.sender !== win.webContents) return;
    setRendererReady(true);
});

export const startHttpServer = (options: {
    onDump: (arg: DumpMessage) => void;
    onListenError: (err: NodeJS.ErrnoException) => void;
    token: () => string;
}) => {
    serverToken = options.token;
    onDump = options.onDump;
    onListenError = options.onListenError;

    if (server) return;

    server = app
        .listen(PORT, '0.0.0.0', () => {
            console.log(`[HTTP Server] Started on port ${PORT}`);
        })
        .on('error', (err: NodeJS.ErrnoException) => {
            listenError = err.code ?? 'error';
            console.error(`[HTTP Server] Error: ${err.message}`, err);
            setTimeout(() => onListenError(err), 3000);
        });

    app.use((req, res) => {
        console.error(`[HTTP Server] 404: ${req.method} ${req.path}`);
        res.status(404).send({ error: `Route not found: ${req.method} ${req.path}` });
    });
};

export const serverStatus = () => ({ listening: Boolean(server?.listening), error: listenError });

export const closeHttpServer = () => {
    pauseLocks.releaseAll();
    if (!server) return;
    const current = server;
    server = null;
    current.close();
};
