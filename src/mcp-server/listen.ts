import http from 'node:http';

export function listenMcp(handle: http.RequestListener, port: number): Promise<http.Server> {
    return new Promise((resolve, reject) => {
        const httpServer = http.createServer(handle);
        httpServer.once('error', reject);
        httpServer.listen(port, '127.0.0.1', () => {
            httpServer.off('error', reject);
            resolve(httpServer);
        });
    });
}
