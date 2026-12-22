import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { isEditorLink } from '../shared/ide-handlers.ts';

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

/**
 * `will-navigate`: the same page (a query or hash change) may reload, a file link of a listed editor goes to the OS,
 * an http(s) link opens in the browser, and every other target, whatever its scheme, is blocked.
 */
export function navigationDecision(target: string, current: string): 'allow' | 'external' | 'deny' {
    if (!URL.canParse(target)) return 'deny';
    if (isEditorLink(target)) return 'allow';
    const next = new URL(target);
    const now = URL.canParse(current) ? new URL(current) : null;
    const pageSchemes = ['http:', 'https:', 'file:'];
    if (
        now &&
        pageSchemes.includes(next.protocol) &&
        next.protocol === now.protocol &&
        next.host === now.host &&
        next.pathname === now.pathname
    ) {
        return 'allow';
    }
    return next.protocol === 'http:' || next.protocol === 'https:' ? 'external' : 'deny';
}
