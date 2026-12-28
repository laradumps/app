import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { portListeners } from './port-listeners.ts';

const free = async (): Promise<number> => {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, '0.0.0.0', resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise((resolve) => probe.close(resolve));
    return port;
};
const answers = (port: number) =>
    fetch(`http://127.0.0.1:${port}/`).then(
        (response) => response.text(),
        () => null
    );

let listeners: ReturnType<typeof portListeners>;
let busy: Server | undefined;
const start = () => (listeners = portListeners((request, response) => response.end(String(request.socket.localPort))));

afterEach(() => {
    listeners.close();
    busy?.close();
    busy = undefined;
});

test('answers on every port at once, and a new list keeps the ones that stay open', async () => {
    const [a, b, c] = [await free(), await free(), await free()];
    start();
    await listeners.listen([a, b]);
    assert.deepEqual([await answers(a), await answers(b)], [String(a), String(b)]);

    assert.deepEqual(await listeners.listen([b, c]), [
        { port: b, error: '' },
        { port: c, error: '' }
    ]);
    assert.deepEqual([await answers(a), await answers(b), await answers(c)], [null, String(b), String(c)]);
});

test('a port in use is reported, the others still answer, and it opens once it is free', async () => {
    const [taken, open] = [await free(), await free()];
    busy = createServer((_request, response) => response.end('other program'));
    await new Promise<void>((resolve) => busy!.listen(taken, '0.0.0.0', resolve));

    start();
    assert.deepEqual(await listeners.listen([taken, open]), [
        { port: taken, error: 'EADDRINUSE' },
        { port: open, error: '' }
    ]);
    assert.equal(await answers(open), String(open));

    await new Promise((resolve) => busy!.close(resolve));
    assert.deepEqual(await listeners.listen([taken, open]), [
        { port: taken, error: '' },
        { port: open, error: '' }
    ]);
    assert.equal(await answers(taken), String(taken));
});

test('two changes in a row end on the last list', async () => {
    const [a, b] = [await free(), await free()];
    start();
    await Promise.all([listeners.listen([a]), listeners.listen([b])]);
    assert.deepEqual([await answers(a), await answers(b)], [null, String(b)]);
});
