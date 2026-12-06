import type { RequestRecord } from '../../lens/request-tree';

type QueryPayload = {
    request_id?: string;
    sent_at?: number;
    related_job?: { display_name?: string } | null;
    queries?: {
        method?: string;
        uri?: string;
        origin?: string;
        kind?: string | null;
        argv?: unknown;
        transaction?: string;
        query?: { time?: number | null };
    };
};

const KIND: Record<string, RequestRecord['kind']> = { livewire: 'livewire', inertia: 'inertia', xhr: 'ajax' };

const commandOf = (argv: unknown) =>
    Array.isArray(argv) ? argv.filter((part, i) => !(i === 0 && /(^|\/)artisan$/.test(String(part)))).join(' ') : '';

function recordOf(id: string, item: QueryPayload): RequestRecord {
    const q = item.queries ?? {};
    const base = { id, route: null, status: 0, duration_ms: 0, started_at: item.sent_at ?? 0, dropped: 0 };
    if (item.related_job) return { ...base, kind: 'job', method: 'JOB', path: item.related_job.display_name || 'Job' };
    if (q.origin === 'console') return { ...base, kind: 'command', method: 'ARTISAN', path: commandOf(q.argv) || 'artisan' };
    return { ...base, kind: KIND[q.kind ?? ''] ?? 'page', method: q.method || 'GET', path: `/${q.uri ?? ''}` };
}

export function requestsOf<T extends QueryPayload>(items: readonly T[]) {
    const records = new Map<string, RequestRecord>();
    const byRequest = new Map<string, T[]>();
    const counts: Record<string, { queries: number }> = {};

    for (const item of items) {
        const id = item.request_id || 'unknown';
        let record = records.get(id);
        if (!record) {
            record = recordOf(id, item);
            records.set(id, record);
            byRequest.set(id, []);
            counts[id] = { queries: 0 };
        }
        byRequest.get(id)!.push(item);
        if (item.queries?.transaction) continue;
        counts[id].queries++;
        record.duration_ms += Number(item.queries?.query?.time ?? 0);
    }

    return { requests: [...records.values()], byRequest, counts };
}
