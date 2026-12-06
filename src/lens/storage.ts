/**
 * The renderer's stores persist to localStorage (settings, mail, logs…). In Lens that is the host page's
 * origin, so vite.lens.config.js points every `localStorage` in the bundle here: only `laradumps.lens*`
 * reaches the real storage, everything else lives in memory for this page view.
 */
const real = (): Storage | null => {
    try {
        return globalThis.localStorage;
    } catch {
        return null;
    }
};

const memory = new Map<string, string>();
const own = (key: string) => key.startsWith('laradumps.lens');

const storage = {
    getItem(key: string): string | null {
        if (own(key)) {
            try {
                return real()?.getItem(key) ?? null;
            } catch {
                return null;
            }
        }
        return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
        if (own(key)) {
            try {
                real()?.setItem(key, String(value));
            } catch {}
            return;
        }
        memory.set(key, String(value));
    },
    removeItem(key: string): void {
        if (own(key)) {
            try {
                real()?.removeItem(key);
            } catch {}
            return;
        }
        memory.delete(key);
    }
};

(globalThis as any).__laradumpsLensStorage = storage;
