import { timingSafeEqual } from 'node:crypto';

export const TOKEN_HEADER = 'x-laradumps-token';

export const DEFAULT_SERVER_TOKEN = '123456';

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

/** Origins of pages served from this machine (local dev hosts): they may post without the token. */
export function isLocalOrigin(origin: string | undefined): boolean {
    if (!origin) return true;
    try {
        const host = new URL(origin).hostname;
        return (
            ['localhost', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost') || host.endsWith('.test')
        );
    } catch {
        return false;
    }
}

const sameToken = (token: string, header: string | undefined): boolean => {
    if (!token || !header) return false;
    const a = Buffer.from(token);
    const b = Buffer.from(header);
    return a.length === b.length && timingSafeEqual(a, b);
};

/** Docker bridge networks and WSL2 (172.16.0.0/12) and Docker Desktop's host network (192.168.65.0/24). */
export function isContainerAddress(remote: string | undefined): boolean {
    const match = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(remote ?? '');
    if (!match) return false;
    const [a, b, c] = match.slice(1).map(Number);
    return (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168 && c === 65);
}

/**
 * The port listens on 0.0.0.0 (Docker on Linux reaches it through the bridge IP), so anything that is not
 * this machine talking from a local page needs the token from the app settings (`app.token` in laradumps.yaml).
 * The default token is public, so it only counts from this machine and from containers: never from the LAN.
 */
export function isAllowed(request: { remote?: string; origin?: string; token: string; header?: string }): boolean {
    const localOrigin = isLocalOrigin(request.origin);
    const loopback = LOOPBACK.includes(request.remote ?? '');
    if (sameToken(request.token, request.header)) {
        if (request.token !== DEFAULT_SERVER_TOKEN) return true;
        return localOrigin && (loopback || isContainerAddress(request.remote));
    }
    return loopback && localOrigin;
}
