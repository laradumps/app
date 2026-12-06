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

/**
 * The port listens on 0.0.0.0 (Docker on Linux reaches it through the bridge IP), so anything that is not
 * this machine talking from a local page needs the token from the app settings (`app.token` in laradumps.yaml).
 */
export function isAllowed(request: { remote?: string; origin?: string; token: string; header?: string }): boolean {
    const localOrigin = isLocalOrigin(request.origin);
    if (sameToken(request.token, request.header)) return request.token !== DEFAULT_SERVER_TOKEN || localOrigin;
    return LOOPBACK.includes(request.remote ?? '') && localOrigin;
}
