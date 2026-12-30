import { ipcMain, type BrowserWindow } from 'electron';
import { contractEvents, frameToInternal } from '../shared/contract.ts';
import { RepeatMemory, localFingerprint } from '../shared/repeats.ts';
import express from 'express';
import { isAllowed, TOKEN_HEADER } from './server-auth';
import { LOCK_ID, PauseLocks } from './pause-locks.ts';
import { localOnly, mcpRoutes } from './mcp-api';
import { portListeners, type PortStatus } from './port-listeners.ts';
import { appPort } from '../shared/server-ports.ts';

const MAX_BUFFERED_DUMPS = 500;

export type DumpMessage = { type: string; content: any };

const dumpListeners: Array<(arg: DumpMessage) => void> = [];

let getWindow: () => BrowserWindow | null = () => null;
let rendererReady = false;
let readyBeforeBind = false;
let started = false;
let onDump: (arg: DumpMessage) => void = () => {};
let serverToken: () => string = () => '';
let ports: () => number[] = () => [];

const queue: DumpMessage[] = [];
const repeats = new RepeatMemory();
const pauseLocks = new PauseLocks();

const enqueue = (item: DumpMessage) => {
    queue.push(item);
    if (queue.length > MAX_BUFFERED_DUMPS) queue.splice(0, queue.length - MAX_BUFFERED_DUMPS);
};

const openWindow = (): BrowserWindow | null => {
    const win = getWindow();
    return win && !win.isDestroyed() ? win : null;
};

const readyWindow = () => (rendererReady ? openWindow() : null);

const noticeOncePerMinute = (channel: string) => {
    let last = 0;
    return (payload: Record<string, unknown> = {}) => {
        if (Date.now() - last < 60_000) return;
        last = Date.now();
        openWindow()?.webContents.send(channel, payload);
    };
};

const noticeRejected = noticeOncePerMinute('server.rejected');
const noticeLegacyClient = noticeOncePerMinute('server.legacy-client');
const noticeOutdatedPackage = noticeOncePerMinute('server.outdated-package');

const deliver = (item: DumpMessage) => {
    if (!readyWindow()) {
        enqueue(item);
        return;
    }
    onDump(item);
};

const flushQueue = () => {
    if (!readyWindow() || queue.length === 0) return;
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

const app = express();
const listeners = portListeners(app);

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
    noticeRejected({ ip: remote });
    res.status(401).send({ error: 'token' });
});

app.use('/api/mcp', localOnly);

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
    noticeLegacyClient();
    return res
        .status(426)
        .send({ error: 'LaraDumps app 5 needs laradumps/laradumps 6.x or laradumps/laradumps-core 5.x' });
});

contractEvents.addEventListener('outdated', () => noticeOutdatedPackage());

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

app.use('/api/mcp', mcpRoutes(readyWindow));

ipcMain.on('renderer:ready', (event) => {
    const win = getWindow();
    if (!win) {
        readyBeforeBind = true;
        return;
    }
    if (event.sender !== win.webContents) return;
    setRendererReady(true);
});

const listenOnPorts = async (): Promise<PortStatus[]> => {
    const status = await listeners.listen(ports());
    appPort.current = (status.find(({ error }) => !error) ?? status[0]).port;
    return status;
};

export const startHttpServer = (options: {
    onDump: (arg: DumpMessage) => void;
    onListenError: (failed: PortStatus) => void;
    token: () => string;
    ports: () => number[];
}) => {
    serverToken = options.token;
    onDump = options.onDump;
    ports = options.ports;

    if (started) return;
    started = true;

    void listenOnPorts().then((status) => {
        const failed = status.filter(({ error }) => error);
        if (failed.length) setTimeout(() => failed.forEach(options.onListenError), 3000);
    });
    ipcMain.handle('server.listen', listenOnPorts);

    app.use((req, res) => {
        console.error(`[HTTP Server] 404: ${req.method} ${req.path}`);
        res.status(404).send({ error: `Route not found: ${req.method} ${req.path}` });
    });
};

export const serverStatus = listeners.status;

export const closeHttpServer = () => {
    pauseLocks.releaseAll();
    listeners.close();
};
