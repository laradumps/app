import type { Payload } from '@ui/types/Payload';
import type { RequestRecord } from './request-tree';
import { callSiteOf } from './query-stats.ts';

export type Shape = {
    sql: string;
    count: number;
    ms: number;
    n_plus_one: boolean;
    file: string | null;
    line: number | null;
    payload?: string;
};
export type Phase = { label: string; start: number; ms: number };
export type Git = { branch: string | null; commit: string | null } | null;

export type Baseline = {
    key: string;
    name: string;
    saved_at: number;
    record_id: string;
    method: string;
    uri: string;
    action: string | null;
    git: Git;
    cold: boolean;
    status: number;
    queries: number;
    n_plus_one: number;
    duplicates: number;
    duration_ms: number;
    query_ms: number;
    memory: number;
    timeline: Phase[];
    shapes: Shape[];
};

export type Run = Omit<Baseline, 'key' | 'name' | 'saved_at'>;

export type ShapeKind = 'added' | 'removed' | 'more' | 'fewer' | 'slower' | 'same';
export type ShapeDiff = { sql: string; kind: ShapeKind; before: Shape | null; after: Shape | null };

export type Comparison = {
    baseline: Baseline;
    run: Run;
    showTime: boolean;
    cold: boolean;
    verdict: 'better' | 'worse' | 'same';
    queries: number;
    nPlusOne: number;
    newNPlusOne: ShapeDiff[];
    slower: ShapeDiff[];
    shapes: ShapeDiff[];
};

export const keyOf = (r: Pick<RequestRecord, 'kind' | 'method' | 'route_uri'> | null | undefined) =>
    r && r.kind !== 'job' && r.route_uri ? `${r.method.toUpperCase()} /${r.route_uri.replace(/^\/+/, '')}` : null;

export const timeMoved = (before: number, after: number) =>
    Math.abs(after - before) >= 10 && Math.abs(after - before) >= before * 0.2;

export const normalizeSql = (sql: string) =>
    sql
        .replace(/'(?:[^'\\]|\\.|'')*'/g, '?')
        .replace(/(?<![\w`."$:])-?\d+(?:\.\d+)?(?![\w`"])/g, '?')
        .replace(/\(\s*\?(?:\s*,\s*\?)*\s*\)/g, '(?)')
        .replace(/\(\?\)(?:\s*,\s*\(\?\))+/g, '(?)');

const merge = (shapes: Shape[]) => {
    const merged = new Map<string, Shape>();
    for (const shape of shapes) {
        const sql = normalizeSql(shape.sql);
        const prev = merged.get(sql);
        merged.set(
            sql,
            prev
                ? {
                      ...prev,
                      count: prev.count + shape.count,
                      ms: Math.round((prev.ms + shape.ms) * 100) / 100,
                      n_plus_one: prev.n_plus_one || shape.n_plus_one
                  }
                : { ...shape, sql }
        );
    }
    return [...merged.values()];
};

export function shapesOf(items: Payload[]): Shape[] {
    const shapes = new Map<string, Shape & { values: Map<string, Set<string>> }>();
    for (const item of items) {
        const queries = item.queries;
        const raw: string | undefined = queries?.query?.pattern;
        if (!queries || queries.transaction || !raw) continue;
        const pattern = normalizeSql(raw);
        const shape = shapes.get(pattern) ?? {
            sql: pattern,
            count: 0,
            ms: 0,
            n_plus_one: false,
            file: item.ide_handle?.real_path ?? null,
            line: Number(item.ide_handle?.line) || null,
            payload: item.id,
            values: new Map<string, Set<string>>()
        };
        shape.count++;
        shape.ms = Math.round((shape.ms + (Number(queries.query.time) || 0)) * 100) / 100;
        const site = callSiteOf(item);
        shape.values.set(site, (shape.values.get(site) ?? new Set<string>()).add(String(queries.query.sql ?? '')));
        shapes.set(pattern, shape);
    }
    return [...shapes.values()].map(({ values, ...shape }) => ({
        ...shape,
        n_plus_one: [...values.values()].some((sqls) => sqls.size > 1)
    }));
}

export function runOf(record: RequestRecord, items: Payload[]): Run {
    const summary = record.summary ?? {};
    return {
        record_id: record.id,
        method: record.method,
        uri: record.route_uri ?? '',
        action: record.action ?? null,
        git: record.git ?? null,
        cold: record.cold === true,
        status: record.status,
        queries: (summary.counts?.queries ?? 0) + (summary.overflow?.queries ?? 0),
        n_plus_one: summary.n_plus_one ?? 0,
        duplicates: 0,
        duration_ms: record.duration_ms,
        query_ms: Math.round(((summary.query_ms ?? 0) + (summary.overflow_query_ms ?? 0)) * 100) / 100,
        memory: record.memory ?? 0,
        timeline: record.timeline ?? [],
        shapes: merge([
            ...shapesOf(items),
            ...(summary.overflow_shapes ?? []).map((s) => ({ ...s, n_plus_one: false, file: null, line: null }))
        ])
    };
}

export function diffShapes(before: Shape[], after: Shape[], withTime: boolean): ShapeDiff[] {
    const old = new Map(merge(before).map((s) => [s.sql, s]));
    const diffs: ShapeDiff[] = [];
    for (const shape of merge(after)) {
        const prev = old.get(shape.sql) ?? null;
        old.delete(shape.sql);
        const kind: ShapeKind = !prev
            ? 'added'
            : shape.count > prev.count
              ? 'more'
              : shape.count < prev.count
                ? 'fewer'
                : withTime && shape.ms >= prev.ms * 1.5 && timeMoved(prev.ms, shape.ms)
                  ? 'slower'
                  : 'same';
        diffs.push({ sql: shape.sql, kind, before: prev, after: shape });
    }
    for (const prev of old.values()) diffs.push({ sql: prev.sql, kind: 'removed', before: prev, after: null });
    const order: ShapeKind[] = ['added', 'more', 'slower', 'removed', 'fewer', 'same'];
    return diffs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

export function compare(baseline: Baseline, run: Run): Comparison {
    const cold = run.cold || baseline.cold;
    const showTime = !cold && timeMoved(baseline.duration_ms, run.duration_ms);
    const shapes = diffShapes(baseline.shapes, run.shapes, !cold);
    const queries = run.queries - baseline.queries;
    const nPlusOne = run.n_plus_one - baseline.n_plus_one;
    const newNPlusOne = shapes.filter(
        (d) => d.after?.n_plus_one && !d.before?.n_plus_one && d.after.count > (d.before?.count ?? 0)
    );
    const slower = shapes.filter((d) => d.kind === 'slower');
    const worse =
        queries > 0 ||
        nPlusOne > 0 ||
        newNPlusOne.length > 0 ||
        (run.status >= 400 && baseline.status < 400) ||
        (showTime && run.duration_ms > baseline.duration_ms);
    const better = queries < 0 || nPlusOne < 0 || (showTime && run.duration_ms < baseline.duration_ms);
    return {
        baseline,
        run,
        showTime,
        cold,
        verdict: worse ? 'worse' : better ? 'better' : 'same',
        queries,
        nPlusOne,
        newNPlusOne,
        slower,
        shapes
    };
}

export const signed = (n: number, unit = '') =>
    `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 100) / 100)}${unit}`;
export const shortSha = (git: Git) => git?.commit?.slice(0, 7) ?? '';
export const gitLabel = (git: Git) =>
    git ? `${git.branch ?? 'detached'}${git.commit ? ` @ ${shortSha(git)}` : ''}` : 'no git';
