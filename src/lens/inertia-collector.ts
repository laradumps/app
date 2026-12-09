import { diff } from './livewire-collector.ts';

export type InertiaStatus = 'ok' | 'error' | 'invalid' | 'exception' | 'cancelled';

export type InertiaEntry = {
    id: string;
    request: string | null;
    kind: 'load' | 'visit' | 'partial' | 'prefetch';
    method: string;
    url: string;
    component: string;
    version: string | null;
    status: InertiaStatus;
    httpStatus: number | null;
    at: number;
    ms: number;
    only: string[];
    except: string[];
    props: Record<string, unknown> | null;
    sizes: Record<string, number>;
    size: number;
    changes: Record<string, [unknown, unknown]>;
    errors: Record<string, unknown>;
    deferred: Record<string, string[]>;
    merge: string[];
    flags: string[];
    message: string;
};

type Page = {
    component?: string;
    url?: string;
    version?: string | null;
    props?: Record<string, unknown>;
    deferredProps?: Record<string, string[]>;
    mergeProps?: string[];
    encryptHistory?: boolean;
    clearHistory?: boolean;
};

type Visit = Record<string, any>;

type Outcome = { status: InertiaStatus; errors: Record<string, unknown>; message: string; httpStatus: number | null };

type Result = Outcome & { page: Page | null; request: string | null };

const MAX_ENTRIES = 200;
const MAX_PROPS_BYTES = 100_000;
const VISIT_FLAGS = ['preserveState', 'preserveScroll', 'replace', 'async'];

export const readPage = (value: unknown): Page | null => {
    let page: any = value;
    if (typeof value === 'string') {
        try {
            page = JSON.parse(value);
        } catch {
            return null;
        }
    }
    return page && typeof page === 'object' && typeof page.component === 'string' ? page : null;
};

const pathOf = (url: unknown): string => {
    try {
        const parsed = new URL(String(url ?? ''), 'http://x');
        return parsed.pathname + parsed.search;
    } catch {
        return '';
    }
};

export function collectInertia(
    target: Pick<EventTarget, 'addEventListener'>,
    emit: (entry: InertiaEntry) => void,
    currentPage: () => unknown = () => null
) {
    const entries: InertiaEntry[] = [];
    const responses: { id: string | null; path: string; status: number }[] = [];
    const results: Result[] = [];
    const lastProps = new Map<string, Record<string, unknown>>();
    const started = new WeakMap<object, number>();
    const settled = new WeakSet<object>();
    const pending = new Set<object>();
    let lastBefore: Visit | null = null;
    let seq = 0;

    const takeResponse = (path: string, exact = false) => {
        const at = responses.findIndex((r) => r.path === path);
        if (at !== -1) return responses.splice(at, 1)[0];
        return exact ? null : (responses.shift() ?? null);
    };

    const record = (
        page: Page | null,
        visit: Visit | null,
        result: Outcome,
        kind: InertiaEntry['kind'],
        request: string | null,
        extraFlags: string[] = []
    ) => {
        const props = page?.props ?? {};
        const sizes: Record<string, number> = {};
        let size = 0;
        for (const key in props) {
            sizes[key] = JSON.stringify(props[key] ?? null)?.length ?? 0;
            size += sizes[key];
        }
        const component = String(page?.component ?? '');
        const before = lastProps.get(component);
        if (page) lastProps.set(component, props);
        const errors = result.errors && Object.keys(result.errors).length ? result.errors : ((props.errors as any) ?? {});
        const entry: InertiaEntry = {
            id: String(++seq),
            request,
            kind,
            method: String(visit?.method ?? 'get').toUpperCase(),
            url: String(page?.url ?? (visit ? pathOf(visit.url) : '')),
            component,
            version: page?.version ?? null,
            status: result.status,
            httpStatus: result.httpStatus,
            at: Date.now(),
            ms: visit && started.has(visit) ? Math.round((performance.now() - started.get(visit)!) * 100) / 100 : 0,
            only: [...(visit?.only ?? [])],
            except: [...(visit?.except ?? [])],
            props: size <= MAX_PROPS_BYTES ? props : null,
            sizes,
            size,
            changes: before && page ? diff(before, props) : {},
            errors: errors && typeof errors === 'object' ? errors : {},
            deferred: page?.deferredProps ?? {},
            merge: [...(page?.mergeProps ?? [])],
            flags: [
                ...(page?.encryptHistory ? ['encryptHistory'] : []),
                ...(page?.clearHistory ? ['clearHistory'] : []),
                ...VISIT_FLAGS.filter((flag) => visit?.[flag] === true),
                ...extraFlags
            ],
            message: result.message
        };
        entries.push(entry);
        if (entries.length > MAX_ENTRIES) entries.shift();
        emit(entry);
    };

    const queue = (page: Page | null, status: InertiaStatus, extra: Partial<Outcome> = {}) => {
        const response = takeResponse(pathOf(page?.url));
        results.push({
            page,
            status,
            errors: extra.errors ?? {},
            message: extra.message ?? '',
            httpStatus: extra.httpStatus ?? response?.status ?? null,
            request: response?.id ?? null
        });
    };

    const on = (name: string, fn: (detail: any) => void) =>
        target.addEventListener(`inertia:${name}`, (event) => {
            try {
                fn((event as CustomEvent).detail ?? {});
            } catch {}
        });

    const settle = (page: Page | null, status: InertiaStatus, errors: Record<string, unknown> = {}) => {
        const cached = pending.size ? null : entries.findLast((e) => e.kind === 'prefetch' && e.url === page?.url);
        if (!cached) return queue(page, status, { errors });
        const outcome = { status, errors, message: '', httpStatus: cached.httpStatus };
        record(page, lastBefore, outcome, 'visit', cached.request, ['prefetched']);
    };

    on('before', ({ visit }) => (lastBefore = visit ?? null));
    on('start', ({ visit }) => {
        if (!visit) return;
        started.set(visit, performance.now());
        if (!visit.prefetch) pending.add(visit);
    });
    on('success', ({ page }) => settle(readPage(page), 'ok'));
    on('error', ({ errors, page }) => settle(readPage(page ?? currentPage()), 'error', errors ?? {}));
    const invalid = ({ response }: any) =>
        queue(null, 'invalid', { httpStatus: Number(response?.status) || null, message: String(response?.statusText ?? '') });
    const exception = ({ exception, error }: any) =>
        queue(null, 'exception', { message: String((exception ?? error)?.message ?? exception ?? error ?? '') });
    on('invalid', invalid);
    on('httpException', invalid);
    on('exception', exception);
    on('networkError', exception);
    on('prefetched', ({ response, visit }) => {
        const page = readPage(response);
        if (visit) settled.add(visit);
        setTimeout(() => {
            const sent = takeResponse(pathOf(page?.url), true);
            const outcome = { status: page ? 'ok' : 'invalid', errors: {}, message: '', httpStatus: sent?.status ?? null } as const;
            record(page, visit ?? null, outcome, 'prefetch', sent?.id ?? null);
        });
    });
    on('finish', ({ visit }) => {
        if (visit) pending.delete(visit);
        if (!visit || settled.has(visit)) return;
        settled.add(visit);
        const kind = visit.only?.length || visit.except?.length ? 'partial' : 'visit';
        if (visit.cancelled || visit.interrupted) {
            record(null, visit, { status: 'cancelled', errors: {}, message: '', httpStatus: null }, kind, null);
            return;
        }
        const result = results.shift();
        if (!result) return;
        record(result.page, visit, result, kind, result.request);
    });

    return {
        entries,
        load(page: unknown, request: string | null) {
            const parsed = readPage(page);
            if (parsed) record(parsed, null, { status: 'ok', errors: {}, message: '', httpStatus: null }, 'load', request);
        },
        response(id: string | null, url: string, status: number) {
            responses.push({ id, path: pathOf(url), status });
            if (responses.length > 50) responses.shift();
        }
    };
}
