import { createServer, type RequestListener, type Server } from 'node:http';

export type PortStatus = { port: number; error: string };

export function portListeners(handle: RequestListener) {
    const servers = new Map<number, Server>();
    let status: PortStatus[] = [];
    let last: Promise<PortStatus[]> = Promise.resolve(status);

    const open = (port: number) =>
        new Promise<PortStatus>((resolve) => {
            const server = createServer(handle);
            server.on('error', (error: NodeJS.ErrnoException) => {
                console.error(`[HTTP Server] Port ${port}: ${error.message}`);
                servers.delete(port);
                resolve({ port, error: error.code ?? 'error' });
            });
            server.listen(port, '0.0.0.0', () => {
                console.log(`[HTTP Server] Started on port ${port}`);
                resolve({ port, error: '' });
            });
            servers.set(port, server);
        });

    const close = (keep: number[] = []) => {
        for (const [port, server] of servers) {
            if (keep.includes(port)) continue;
            servers.delete(port);
            server.close();
        }
    };

    const listen = (ports: number[]) =>
        (last = last.then(async () => {
            close(ports);
            status = await Promise.all(ports.map((port) => (servers.has(port) ? { port, error: '' } : open(port))));
            return status;
        }));

    return { listen, close, status: () => status };
}
