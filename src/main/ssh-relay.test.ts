import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { Duplex } from 'node:stream';
import { createRelay } from './ssh-relay.ts';

const received: { method?: string; url?: string; token: unknown; body: any }[] = [];
const app = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request.setEncoding('utf8')) body += chunk;
    received.push({
        method: request.method,
        url: request.url,
        token: request.headers['x-laradumps-token'],
        body: body && JSON.parse(body)
    });
    response.setHeader('Content-Type', 'application/json');
    response.end(request.method === 'GET' ? '{"active":true}' : '{"accepted":1}');
});
await new Promise<void>((done) => app.listen(0, '127.0.0.1', done));

const relay = createRelay({
    port: () => (app.address() as AddressInfo).port,
    token: () => 'local-token',
    screen: 'staging',
    newWindow: false
});

const channel = (socket: net.Socket) =>
    new Duplex({
        read() {},
        write: (chunk, _encoding, done) => void socket.write(chunk, () => done()),
        final: (done) => void socket.end(() => done())
    }).on('newListener', () => {});

const tunnel = net.createServer((socket) => {
    const stream = channel(socket);
    socket.on('data', (chunk) => {
        for (let i = 0; i < chunk.length; i += 7) stream.push(chunk.subarray(i, i + 7));
    });
    socket.on('close', () => stream.destroy());
    socket.on('error', () => stream.destroy());
    relay.emit('connection', stream);
});
await new Promise<void>((done) => tunnel.listen(0, '127.0.0.1', done));
const remote = `http://127.0.0.1:${(tunnel.address() as AddressInfo).port}`;

test.after(() => {
    app.closeAllConnections();
    app.close();
    tunnel.close();
});

const post = (body: string) =>
    fetch(`${remote}/v5/ingest`, {
        method: 'POST',
        body,
        headers: { Connection: 'close' },
        signal: AbortSignal.timeout(2000)
    });

test('a dump with accents and emoji arrives whole and PHP gets the answer of the app', async () => {
    received.length = 0;
    const frame = {
        v: 5,
        items: [
            { type: 'dump', body: 'São João 🎉 {"a":1}' },
            { type: 'patch', body: {} }
        ]
    };

    const answer = await post(JSON.stringify(frame));

    assert.deepEqual(await answer.json(), { accepted: 1 });
    assert.equal(received[0].token, 'local-token');
    assert.deepEqual(received[0].body.items, [{ ...frame.items[0], ui: { screen: 'staging' } }, frame.items[1]]);
});

test('the pause lock of the app can be asked', async () => {
    const answer = await fetch(`${remote}/v5/locks/0123456789ab`, { headers: { Connection: 'close' } });

    assert.deepEqual(await answer.json(), { active: true });
});

test('the other machine never reaches the rest of the API and a broken body is refused', async () => {
    received.length = 0;

    for (const path of ['/api/mcp/logs', '/v5/locks/../../api/mcp/logs', '/v5/ingest?x=1']) {
        assert.equal((await fetch(remote + path, { headers: { Connection: 'close' } })).status, 404);
    }
    assert.equal((await post('{"items":[')).status, 400);
    assert.deepEqual(received, []);
});
