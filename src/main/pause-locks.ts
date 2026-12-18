/**
 * Locks behind `ds()->pause()`. The PHP side sends a `pause` item with a lock id and its timeout, then polls
 * `GET /v5/locks/:id` until the lock is gone. The lock goes when the user presses Continue, when its timeout
 * passes (so a forgotten pause never holds a request forever), or when the app quits.
 */

export const MAX_PAUSE_SECONDS = 3600;
const DEFAULT_PAUSE_SECONDS = 300;
const MAX_LOCKS = 200;
export const LOCK_ID = /^[A-Za-z0-9-]{8,64}$/;

export class PauseLocks {
    private locks = new Map<string, number>();

    /** Registers a lock; returns false for an id that is not one or when too many are held. */
    add(id: unknown, timeoutSeconds: unknown, now = Date.now()): boolean {
        if (typeof id !== 'string' || !LOCK_ID.test(id)) return false;
        this.prune(now);
        if (!this.locks.has(id) && this.locks.size >= MAX_LOCKS) return false;
        const seconds = typeof timeoutSeconds === 'number' && timeoutSeconds > 0 ? timeoutSeconds : DEFAULT_PAUSE_SECONDS;
        this.locks.set(id, now + Math.min(seconds, MAX_PAUSE_SECONDS) * 1000);
        return true;
    }

    isActive(id: string, now = Date.now()): boolean {
        const until = this.locks.get(id);
        if (until === undefined) return false;
        if (until > now) return true;
        this.locks.delete(id);
        return false;
    }

    release(id: unknown): boolean {
        return typeof id === 'string' && this.locks.delete(id);
    }

    releaseAll(): number {
        const count = this.locks.size;
        this.locks.clear();
        return count;
    }

    get size(): number {
        return this.locks.size;
    }

    private prune(now: number): void {
        for (const [id, until] of this.locks) if (until <= now) this.locks.delete(id);
    }
}
