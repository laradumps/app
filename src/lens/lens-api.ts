import type { LensBoot } from './loader';

type Boot = Pick<LensBoot, 'base' | 'page' | 'token'>;

export type PageQuery = { since: string | null; jobs: string[]; backend: string | null };
export type HistoryQuery = { q: string; status: string; from: number | null };

export const validPage = (page: unknown): string | null =>
    typeof page === 'string' && /^[a-f0-9]{32}$/.test(page) ? page : null;

export function createLensApi(boot: Boot) {
    const pageUrl = (path = '') => `${boot.base}/pages/${boot.page}${path}`;
    const token = `token=${encodeURIComponent(boot.token)}`;
    const url = (path: string, query = '') => `${pageUrl(path)}?${token}${query}`;
    const enc = encodeURIComponent;

    const json = async (path: string, init: RequestInit = {}, query = '') => {
        try {
            const res = await fetch(url(path, query), {
                ...init,
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                cache: 'no-store'
            });
            return res.ok ? await res.json() : null;
        } catch {
            return null;
        }
    };

    const page = (q: PageQuery) => {
        if (!q.since && !q.jobs.length && !q.backend && typeof window !== 'undefined') {
            const win = window as Window & { __laradumpsLensPreload?: { page: string; promise: Promise<Response> } };
            if (win.__laradumpsLensPreload?.page === boot.page) {
                const preloaded = win.__laradumpsLensPreload.promise;
                delete win.__laradumpsLensPreload;
                return preloaded;
            }
        }
        return fetch(
            url(
                '',
                `&light=1${q.since ? `&since=${enc(q.since)}` : `&left=${enc(window.__laradumpsLensNet?.left ?? '')}`}` +
                    (q.jobs.length ? `&jobs=${q.jobs.join(',')}` : '') +
                    `&backend=${enc(q.backend ?? '')}`
            ),
            { headers: { Accept: 'application/json' }, cache: 'no-store' }
        );
    };

    const records = async (ids: string[]) => {
        const res = await fetch(url('/records', `&ids=${ids.map(enc).join(',')}`), {
            headers: { Accept: 'application/json' },
            cache: 'no-store'
        });
        return res.ok ? ((await res.json()).requests ?? []) : [];
    };

    const history = async (q: HistoryQuery) => {
        const data = await json(
            '/history',
            {},
            `&q=${enc(q.q)}&status=${enc(q.status)}${q.from ? `&from=${q.from}` : ''}`
        );
        return data ? (data.requests ?? []) : null;
    };

    const clearHistory = async () => (await json('/history', { method: 'DELETE' })) !== null;

    return {
        url,
        json,
        page,
        records,
        history,
        clearHistory,
        explainUrl: (requestId: string, payloadId: string) => url(`/explain/${enc(requestId)}/${enc(payloadId)}`)
    };
}
