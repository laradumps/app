import { toRaw } from 'vue';

type Dated = { log_id: string; created_at: Date | string };
type Bucket<T> = Record<string, T>;

export const PAGE_SIZE = 25;
export const MAX_SHOWN = PAGE_SIZE * 5;
const MAX_WAITING = PAGE_SIZE * 5;

const timeOf = (value: Date | string | number) => new Date(value).getTime();

export function dropOldest<T>(items: Bucket<T>, max: number, dateOf: (item: T) => Date | string, keep?: string | null) {
    const raw = toRaw(items);
    const ids = Object.keys(raw);
    const extra = ids.length - max;
    if (extra <= 0) return;

    const byAge = ids.map((id) => ({ id, time: timeOf(dateOf(raw[id])) }));
    byAge.sort((a, b) => a.time - b.time);
    for (let i = 0; i < extra; i++) {
        if (byAge[i].id !== keep) delete items[byAge[i].id];
    }
}

const lineOf = (id: string) => Number(id.split('_').pop()) || 0;

export const newestFirst = <T extends Dated>(items: T[]): T[] =>
    items
        .map((item, arrival) => ({ item, arrival, time: timeOf(item.created_at || 0) }))
        .sort((a, b) => b.time - a.time || lineOf(b.item.log_id) - lineOf(a.item.log_id) || b.arrival - a.arrival)
        .map(({ item }) => item);

export const dropOldestLogs = <T extends Dated>(items: Bucket<T>, max: number) =>
    dropOldest(items, max, (item) => item.created_at);

export const dropWaiting = <T extends Dated>(waiting: Bucket<T>) => dropOldestLogs(waiting, MAX_WAITING);

export function bucketFor<T>(shown: Bucket<T>, waiting: Bucket<T>, id: string): Bucket<T> {
    if (shown[id]) return shown;
    if (waiting[id]) return waiting;
    return Object.keys(toRaw(shown)).length >= PAGE_SIZE ? waiting : shown;
}

export function showWaiting<T extends Dated>(shown: Bucket<T>, waiting: Bucket<T>, all: boolean) {
    const oldestFirst = Object.values(toRaw(waiting)).sort((a, b) => timeOf(a.created_at) - timeOf(b.created_at));
    for (const item of all ? oldestFirst : oldestFirst.slice(0, PAGE_SIZE)) {
        shown[item.log_id] = item;
        delete waiting[item.log_id];
    }
}
