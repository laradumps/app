import { ref } from 'vue';
import type { Payload } from '@ui/types/Payload';

export type QueryGroup = { sql: string; source: string; runs: number; suggestion?: string | null };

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
export type SlowQuery = { sql: string; source: string; time: number };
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

const sourceOf = (item: Payload) => {
    const handle = item.ide_handle;
    return handle?.class_name && handle.class_name !== 'empty' ? `${handle.class_name}:${handle.line}` : '';
};

export function queryStatsOf(items: Payload[]): QueryStats {
    const runs = new Map<string, QueryGroup>();
    const shapes = new Map<string, { group: QueryGroup; sqls: Set<string>; eloquent: boolean }>();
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
        if (!slowest || ms > slowest.time) slowest = { sql, source, time: ms };
        if (!sql) continue;

        const scope = `${item.request_id}\0${queries.query.connectionName ?? ''}`;
        const run = runs.get(`${scope}\0${sql}`) ?? { sql, source, runs: 0 };
        run.runs++;
        runs.set(`${scope}\0${sql}`, run);

        if (queries.query.pattern) {
            const key = `${scope}\0${queries.query.pattern}\0${item.ide_handle?.real_path ?? ''}:${item.ide_handle?.line ?? ''}`;
            const shape = shapes.get(key) ?? {
                group: { sql: queries.query.pattern, source, runs: 0 },
                sqls: new Set<string>(),
                eloquent: true
            };
            shape.group.runs++;
            shape.sqls.add(sql);
            shape.eloquent &&= queries.query.eloquent !== false;
            shapes.set(key, shape);
        }
    }

    const duplicateGroups = [...runs.values()].filter((g) => g.runs > 1).sort((a, b) => b.runs - a.runs);
    const nPlusOneGroups = [...shapes.values()]
        .filter((s) => s.sqls.size > 1)
        .map((s) => ({ ...s.group, suggestion: s.eloquent ? suggestRelation(s.group.sql) : null }))
        .sort((a, b) => b.runs - a.runs);

    return {
        count,
        time,
        duplicates: duplicateGroups.reduce((sum, g) => sum + g.runs, 0),
        nPlusOne: nPlusOneGroups.length,
        failed: failedQueries.length,
        slowest,
        nPlusOneGroups,
        duplicateGroups,
        failedQueries
    };
}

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
