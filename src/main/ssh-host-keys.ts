import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type KnownHosts = Record<string, string>;
export type HostKeyStatus = 'trusted' | 'new' | 'changed';

export const hostId = (host: string, port: number | string = 22): string => `${host}:${port}`;

export const fingerprint = (key: Buffer): string =>
    `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;

export const hostKeyStatus = (known: KnownHosts, id: string, print: string): HostKeyStatus => {
    if (!(id in known)) return 'new';
    return known[id] === print ? 'trusted' : 'changed';
};

export const readKnownHosts = (file: string): KnownHosts => {
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
        return {};
    }
};

export const trustHost = (file: string, id: string, print: string): void => {
    const known = readKnownHosts(file);
    known[id] = print;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(known, null, 2), { mode: 0o600 });
};
