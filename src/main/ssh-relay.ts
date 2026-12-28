import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

const MAX_BODY = 50 * 1024 * 1024;

type Relay = { port: () => number; token: () => string; screen: string; newWindow: boolean };

const readBody = async (request: IncomingMessage): Promise<Buffer | null> => {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY) return null;
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
};

const toScreen = (body: Buffer, { screen, newWindow }: Relay): string => {
    const frame = JSON.parse(body.toString('utf8'));
    for (const item of Array.isArray(frame?.items) ? frame.items : []) {
        if (item?.type === 'patch') continue;
        item.ui = { ...item.ui, screen, ...(newWindow ? { window: true } : {}) };
    }
    return JSON.stringify(frame);
};

const relay = async (request: IncomingMessage, response: ServerResponse, options: Relay): Promise<void> => {
    const reply = (status: number, body = '{}') =>
        response.writeHead(status, { 'Content-Type': 'application/json' }).end(body);
    const url = request.url ?? '';
    const ingest = request.method === 'POST' && url === '/v5/ingest';
    const lock = request.method === 'GET' && /^\/v5\/locks\/[A-Za-z0-9-]{8,64}$/.test(url);
    if (!ingest && !lock) return void reply(404);

    let body: string | undefined;
    if (ingest) {
        const raw = await readBody(request);
        if (!raw) return void reply(413);
        try {
            body = toScreen(raw, options);
        } catch {
            return void reply(400);
        }
    }

    const answer = await fetch(`http://127.0.0.1:${options.port()}${url}`, {
        method: request.method,
        headers: { 'Content-Type': 'application/json', 'X-LaraDumps-Token': options.token() },
        body
    });
    reply(answer.status, await answer.text());
};

/** Answers the PHP of the other machine: only dumps and pause locks go through, never the rest of the app's API. */
export const createRelay = (options: Relay): Server =>
    createServer((request, response) => {
        relay(request, response, options).catch((error) => {
            console.error('SSH relay:', error);
            if (!response.headersSent) response.writeHead(502);
            response.end();
        });
    });
