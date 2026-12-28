import { ipcMain, type BrowserWindow } from 'electron';
import { randomUUID } from 'crypto';
import { Router, type RequestHandler } from 'express';
import { applyLimit, slimForMcp } from './http-utils';
import { readLensStore } from './lens-files.ts';
import { findLensRecord, lensDigest, lensRows, LENS_RECORD_ID } from '../shared/lens-mcp.ts';

export const PORT = 9191;
const QUERY_TIMEOUT_MS = 5000;
const PROFILER_TOP_ENTRIES = 10;
const LIST_ERROR = 'Store not initialized or error retrieving';
const LENS_EMPTY =
    'Lens has no requests for this project. It records while APP_DEBUG=true and keeps each page 10 minutes after its last request.';

type QueryDown = { status: number; body: { error: string } };
type QueryResult = { down?: QueryDown; body?: any };

const isLocalApiCall = (req) =>
    !req.headers.origin &&
    [`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`].includes(req.headers.host) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

export const localOnly: RequestHandler = (req, res, next) => {
    if (isLocalApiCall(req)) return next();
    res.status(403).send({ error: 'Forbidden' });
};

const sendDown = (res, result: QueryResult) => {
    if (!result.down) return false;
    res.status(result.down.status).send(result.down.body);
    return true;
};

const projectOf = (req) => (typeof req.query.project === 'string' ? { project: req.query.project } : {});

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

export const mcpRoutes = (readyWindow: () => BrowserWindow | null): Router => {
    const router = Router();

    const queryRenderer = (kind: string, params: Record<string, unknown> = {}): Promise<QueryResult> => {
        const win = readyWindow();
        if (!win) {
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
                resolve(body?.not_found ? { down: { status: 404, body: { error: body.not_found } } } : { body });
            });

            win.webContents.send('mcp.query', { id, kind, params });
        });
    };

    const readList = async (req, res, kind: string, label: string, errorMessage: string, slim: boolean) => {
        try {
            const result = await queryRenderer(kind, projectOf(req));
            if (sendDown(res, result)) return;
            if (result.body?.error) return res.status(503).send({ error: errorMessage });
            const data = applyLimit(result.body?.data, limitOf(result.body));
            res.send(slim ? slimForMcp(data) : data);
        } catch (e) {
            console.error(label, e);
            res.status(503).send({ error: errorMessage });
        }
    };

    router.get('/health', async (req, res) => {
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

    router.get('/logs', (req, res) => readList(req, res, 'logs', '[MCP Logs Error]', `${LIST_ERROR} logs`, true));
    router.get('/dumps', (req, res) => readList(req, res, 'dumps', '[MCP Dumps Error]', `${LIST_ERROR} dumps`, true));

    router.get('/project-info', async (req, res) => {
        try {
            const result = await queryRenderer('project-info', projectOf(req));
            if (sendDown(res, result)) return;
            if (result.body?.disabled)
                return res.status(503).send({ error: 'MCP is turned off in LaraDumps settings' });
            if (!result.body?.data) return res.status(404).send({ error: 'No project is selected in LaraDumps' });
            res.send(result.body.data);
        } catch (e) {
            console.error('[MCP Project Info Error]', e);
            res.status(503).send({ error: e.toString() });
        }
    });

    router.get('/profiler', async (req, res) => {
        try {
            const result = await queryRenderer('profiler', projectOf(req));
            if (sendDown(res, result)) return;
            const profiles = Array.isArray(result.body?.data) ? result.body.data : [];
            res.send(buildProfiler(profiles, req.query));
        } catch (e) {
            console.error('[MCP Profiler Error]', e);
            res.status(503).send({ error: 'Store not initialized or error retrieving profiler data' });
        }
    });

    router.get('/search', async (req, res) => {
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

    router.post('/clear-logs', (req, res) => runAction(res, 'action:clear-logs', {}, 'Store not initialized'));
    router.post('/clear-dumps', (req, res) =>
        runAction(res, 'action:clear-dumps', {}, 'Store or clearAll not initialized')
    );
    router.post('/toggle-env', (req, res) =>
        runAction(res, 'action:toggle-env', { env: req.body?.env, action: req.body?.action }, 'Store not initialized')
    );

    const lensRecords = async (req, res) => {
        const result = await queryRenderer('project-info', projectOf(req));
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

    router.get('/lens/requests', async (req, res) => {
        try {
            const store = await lensRecords(req, res);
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

    router.get('/lens/requests/:id', async (req, res) => {
        try {
            const id = String(req.params.id);
            if (id !== 'latest' && !LENS_RECORD_ID.test(id))
                return res.status(400).send({ error: 'Invalid request id' });
            const store = await lensRecords(req, res);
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

    return router;
};
