import fs from 'node:fs';
import path from 'node:path';

export interface Crash {
    at: number;
    where: 'main' | 'window';
    reason: string;
    detail: string;
    version: string;
}

const RELAUNCH_WINDOW_MS = 60_000;

export const recordCrash = (file: string, crash: Crash): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(crash));
};

export const takeCrash = (file: string): Crash | null => {
    try {
        const crash = JSON.parse(fs.readFileSync(file, 'utf8'));
        fs.rmSync(file, { force: true });
        return crash && typeof crash.at === 'number' ? crash : null;
    } catch {
        return null;
    }
};

export const shouldRelaunch = (previous: Crash | null, now: number): boolean =>
    !previous || now - previous.at > RELAUNCH_WINDOW_MS;

const TRANSIENT_NETWORK_CODES = [
    'net::ERR_NETWORK_CHANGED',
    'net::ERR_INTERNET_DISCONNECTED',
    'net::ERR_CONNECTION_RESET',
    'net::ERR_CONNECTION_ABORTED',
    'net::ERR_CONNECTION_CLOSED',
    'net::ERR_ADDRESS_UNREACHABLE',
    'net::ERR_NAME_NOT_RESOLVED',
    'net::ERR_TIMED_OUT',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'ENETUNREACH'
];

export const isTransientNetworkError = (error: unknown): boolean => {
    if (!error) return false;
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
    return TRANSIENT_NETWORK_CODES.some((token) => message.includes(token) || code === token);
};

export const describeCrash = (crash: Crash): string =>
    [
        `LaraDumps ${crash.version}, ${new Date(crash.at).toISOString()}`,
        `${crash.where === 'main' ? 'App' : 'Window'}: ${crash.reason}`,
        crash.detail
    ]
        .filter(Boolean)
        .join('\n');
