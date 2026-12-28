import { projectKey } from '@shared/project-path';

type Entry = { total: number; waiting: number; since: number; last: number };
type SavedActivity = [path: string, screens: [screen: string, entry: Entry][]][];
export type IdleObserver = { screen: string; waiting: number; since: number };

export const IDLE_AFTER = 30 * 60_000;
const OPT_IN = ['queries', 'http', 'jobs', 'mail', 'profiler'];

const projects = new Map<string, Map<string, Entry>>();

export const recordEntry = (path: string, screen: string, now = Date.now()): void => {
    const key = projectKey(path);
    const screens = projects.get(key) ?? new Map<string, Entry>();
    projects.set(key, screens);
    const entry = screens.get(screen) ?? { total: 0, waiting: 0, since: now, last: now };
    entry.total++;
    entry.waiting++;
    entry.last = now;
    screens.set(screen, entry);
};

export const markOpened = (path: string, screens: string[], now = Date.now()): void => {
    for (const screen of screens) {
        const entry = projects.get(projectKey(path))?.get(screen);
        if (entry) Object.assign(entry, { waiting: 0, since: now });
    }
};

export const totalOf = (path: string, screen: string): number =>
    projects.get(projectKey(path))?.get(screen)?.total ?? 0;

export const lastEntryAt = (path: string): number | null => {
    const last = [...(projects.get(projectKey(path))?.values() ?? [])].map((entry) => entry.last);
    return last.length ? Math.max(...last) : null;
};

export const idleObservers = (path: string, on: string[], now = Date.now()): IdleObserver[] =>
    on.flatMap((screen) => {
        const entry = OPT_IN.includes(screen) && projects.get(projectKey(path))?.get(screen);
        if (!entry || !entry.waiting || now - entry.since < IDLE_AFTER || now - entry.last >= IDLE_AFTER) return [];
        return [{ screen, waiting: entry.waiting, since: entry.since }];
    });

export const forgetActivity = (path: string): void => {
    projects.delete(projectKey(path));
};

export const savedActivity = (): SavedActivity => [...projects].map(([path, screens]) => [path, [...screens]]);

export const restoreActivity = (saved: SavedActivity): void => {
    for (const [path, screens] of saved) projects.set(path, new Map(screens));
};
