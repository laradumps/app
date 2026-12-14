import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const EXTERNAL_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** What `shell.openExternal` may open. Never `file:`: the OS would run whatever the path points at. */
export function externalUrlAllowed(url: unknown): boolean {
    try {
        return EXTERNAL_PROTOCOLS.includes(new URL(String(url)).protocol);
    } catch {
        return false;
    }
}

/** A mail attachment on disk, for `shell.showItemInFolder`: an existing regular file, symlinks resolved. */
export function attachmentPath(path: unknown): string | null {
    if (typeof path !== 'string' || path === '' || path.includes('\0') || !isAbsolute(path) || /^[\\/]{2}/.test(path)) {
        return null;
    }
    try {
        const real = realpathSync(path);
        return statSync(real).isFile() ? real : null;
    } catch {
        return null;
    }
}
