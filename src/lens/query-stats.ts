import { ref } from 'vue';
import type { Payload } from '@ui/types/Payload';

export type QueryGroup = {
    sql: string;
    source: string;
    sources: string[];
    runs: number;
    requests: number;
    suggestion?: string | null;
};

type ScopedGroup = QueryGroup & { key: string };

const mergeAcrossRequests = (groups: ScopedGroup[]): QueryGroup[] => {
    const merged = new Map<string, QueryGroup>();
    for (const { key, ...group } of groups) {
        const seen = merged.get(key);
        if (!seen) {
            merged.set(key, { ...group, sources: [...group.sources] });
            continue;
        }
        seen.runs = Math.max(seen.runs, group.runs);
        seen.requests++;
        for (const source of group.sources) if (!seen.sources.includes(source)) seen.sources.push(source);
    }
    return [...merged.values()].sort((a, b) => b.runs * b.requests - a.runs * a.requests);
};

const addSource = (group: QueryGroup, source: string) => {
    if (source && !group.sources.includes(source)) group.sources.push(source);
};

const toCamel = (name: string) => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

const singularize = (word: string) => {
    if (word.endsWith('ies') && word.length > 3) return `${word.slice(0, -3)}y`;
    if (/(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
    if (word.endsWith('s') && !word.endsWith('ss') && word.length > 2) return word.slice(0, -1);
    return word;
};

/** Infers the likely Eloquent relation name for an N+1 SELECT query (e.g. `->with('user')`). */
export function suggestRelation(sql: string): string | null {
    const fromMatch = /\bfrom\s+[`"']?([a-zA-Z0-9_]+)[`"']?/i.exec(sql);
    if (!fromMatch) return null;
    const table = fromMatch[1].toLowerCase();
    const whereMatch = /\bwhere\s+(?:[`"']?[a-zA-Z0-9_]+[`"']?\.)?[`"']?([a-zA-Z0-9_]+)[`"']?\s*(?:=|in\s*\()/i.exec(
        sql
    );
    const col = whereMatch?.[1]?.toLowerCase() ?? '';
    if (!col) return null;
    // Lookup by primary key (`where id = ?`) -> belongsTo singular relation; lookup by foreign key (`where user_id = ?`) -> hasMany plural relation.
    const relation = col === 'id' || col === 'uuid' ? toCamel(singularize(table)) : toCamel(table);
    return relation ? `->with('${relation}')` : null;
}
export type SlowQuery = { sql: string; source: string; time: number; id: string; requestId: string };
export type FailedQuery = { sql: string; source: string; error: string };

export type QueryStats = {
    count: number;
    time: number;
    duplicates: number;
    nPlusOne: number;
    failed: number;
    slowest: SlowQuery | null;
    nPlusOneGroups: QueryGroup[];
    duplicateGroups: QueryGroup[];
    failedQueries: FailedQuery[];
};

export const callSiteOf = (item: Payload): string =>
    item.queries?.query?.site || `${item.ide_handle?.real_path ?? ''}:${item.ide_handle?.line ?? ''}`;

const sourceOf = (item: Payload) => {
    const handle = item.ide_handle;
    return handle?.class_name && handle.class_name !== 'empty' ? `${handle.class_name}:${handle.line}` : '';
};

export function queryStatsOf(items: Payload[]): QueryStats {
    const runs = new Map<string, ScopedGroup>();
    const shapes = new Map<string, { group: ScopedGroup; sqls: Set<string>; eloquent: boolean }>();
    const failedQueries: FailedQuery[] = [];
    let count = 0;
    let time = 0;
    let slowest: SlowQuery | null = null;

    for (const item of items) {
        const queries = item.queries;
        if (!queries || queries.transaction) continue;

        count++;
        const sql: string = queries.query?.sql ?? '';
        const source = sourceOf(item);
        const ms = Number(queries.query?.time) || 0;
        time += ms;

        if (queries.failed) failedQueries.push({ sql, source, error: String(queries.error ?? '') });
        if (!slowest || ms > slowest.time)
            slowest = { sql, source, time: ms, id: String(item.id ?? ''), requestId: String(item.request_id ?? '') };
        if (!sql) continue;

        const connection = queries.query.connectionName ?? '';
        const scope = `${item.request_id}\0${connection}`;
        const run = runs.get(`${scope}\0${sql}`) ?? {
            key: `${connection}\0${sql}`,
            sql,
            source,
            sources: [],
            runs: 0,
            requests: 1
        };
        run.runs++;
        addSource(run, source);
        runs.set(`${scope}\0${sql}`, run);

        if (queries.query.pattern) {
            const site = `${connection}\0${queries.query.pattern}\0${callSiteOf(item)}`;
            const key = `${item.request_id}\0${site}`;
            const shape = shapes.get(key) ?? {
                group: { key: site, sql: queries.query.pattern, source, sources: [], runs: 0, requests: 1 },
                sqls: new Set<string>(),
                eloquent: true
            };
            shape.group.runs++;
            addSource(shape.group, source);
            shape.sqls.add(sql);
            shape.eloquent &&= queries.query.eloquent !== false;
            shapes.set(key, shape);
        }
    }

    const repeated = [...runs.values()].filter((g) => g.runs > 1);
    const duplicateGroups = mergeAcrossRequests(repeated);
    const nPlusOneGroups = mergeAcrossRequests(
        [...shapes.values()]
            .filter((s) => s.sqls.size > 1)
            .map((s) => ({ ...s.group, suggestion: s.eloquent ? suggestRelation(s.group.sql) : null }))
    );

    return {
        count,
        time,
        duplicates: repeated.reduce((sum, g) => sum + g.runs, 0),
        nPlusOne: nPlusOneGroups.length,
        failed: failedQueries.length,
        slowest,
        nPlusOneGroups,
        duplicateGroups,
        failedQueries
    };
}

export const LONG_SQL_CHARS = 1000;
export const longSqlLabel = (sql: string): string | null =>
    sql.length < LONG_SQL_CHARS ? null : `${(sql.length / 1000).toFixed(1).replace(/\.0$/, '')}k chars`;

export const SLOW_QUERY_MS = 100;
export const slowQueryMs = ref(SLOW_QUERY_MS);
export const setSlowQueryMs = (value: unknown) => {
    const ms = Number(value);
    slowQueryMs.value = Number.isFinite(ms) && ms > 0 ? ms : SLOW_QUERY_MS;
};
export const SLOW_REQUEST_MS = 1000;
const ERROR_LEVELS = ['error', 'critical', 'alert', 'emergency'];

type LogLike = { level: string; exception: unknown };
export const isErrorLog = (log: LogLike) => Boolean(log.exception) || ERROR_LEVELS.includes(log.level.toLowerCase());
export const isWarningLog = (log: LogLike) => !log.exception && log.level.toLowerCase() === 'warning';
