/**
 * Lens records for the local MCP server. The Laravel package writes them to
 * `storage/framework/laradumps/lens` (one JSON record per line): a `<32 hex>.jsonl` file per browser page and
 * `backend.jsonl` for jobs, commands and tests. The app reads those files (src/main/lens-files.ts) and this
 * module turns them into a list and a per-request digest an AI can read. No zod, no Vue: main and tests import it.
 *
 * What goes out is redacted like `php artisan lens:context` (laradumps-core Actions/Redact): any key whose
 * name contains one of REDACT_KEYS is replaced, in arrays, dump trees, JSON text, `key: value` lines and query strings.
 */

import { traceLines } from './trace-lines.ts';

export type LensRecord = Record<string, any>;

export type LensRow = {
    id: string;
    at: string;
    kind: string;
    method: string;
    path: string;
    route: string;
    status: number;
    ms: number;
    queries: number;
    n_plus_one: number;
    duplicates: number;
    failed_queries: number;
    issues: string[];
};

export type LensListOptions = {
    issues?: boolean;
    route?: string;
    kind?: string;
    limit?: number;
};

export const LENS_DIR = ['storage', 'framework', 'laradumps', 'lens'];
export const LENS_PAGE_FILE = /^[a-f0-9]{32}\.jsonl$/;
export const LENS_BACKEND_FILE = 'backend.jsonl';
export const LENS_RECORD_ID = /^[A-Za-z0-9_.:-]{1,80}$/;

export const REDACTED = '[redacted]';
export const REDACT_KEYS = [
    'password',
    'token',
    'authorization',
    'secret',
    'cookie',
    'api_key',
    'api-key',
    'apikey',
    'access_key',
    'private_key',
    'app_key',
    'passwd',
    'credential'
];

export const MAX_DIGEST_CHARS = 16000;
export const SLOW_QUERY_MS = 100;
export const SLOW_REQUEST_MS = 1000;
const MAX_SQL_CHARS = 300;
const MAX_SHAPES = 15;
const MAX_LIST_ITEMS = 10;
const ERROR_LEVELS = ['error', 'critical', 'alert', 'emergency'];

const num = (value: unknown): number => {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? parseFloat(value) : NaN;
    return Number.isFinite(n) ? n : 0;
};

const str = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

const obj = (value: unknown): Record<string, any> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {};

const cut = (value: string, max: number): string => (value.length > max ? value.slice(0, max - 1) + '…' : value);

// ---------------------------------------------------------------- reading

/** Records of one store file. A torn last line (the file is being written) is skipped. */
export function parseLensLines(text: string, page: string): LensRecord[] {
    const records: LensRecord[] = [];
    for (const line of text.split('\n')) {
        if (line.trim() === '') continue;
        try {
            const decoded = JSON.parse(line);
            if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) records.push({ page, ...decoded });
        } catch {
            // a line still being written, or a broken one
        }
    }
    return records;
}

/** Newest first, without the `limit` markers the store writes when a page is full. */
export function sortLensRecords(records: LensRecord[]): LensRecord[] {
    return records
        .filter((record) => record.kind !== 'limit' && typeof record.id === 'string')
        .sort((a, b) => num(b.started_at) - num(a.started_at));
}

export function findLensRecord(records: LensRecord[], id: string): LensRecord | null {
    const sorted = sortLensRecords(records);
    if (id === 'latest') return sorted[0] ?? null;
    return sorted.find((record) => record.id === id) ?? null;
}

// ---------------------------------------------------------------- list

const queryCount = (summary: Record<string, any>): number => num(summary.queries) + num(obj(summary.overflow).queries);

/** Why a request is worth a look: the same criteria as `php artisan lens:requests --issues`. */
export function issuesOf(record: LensRecord): string[] {
    const summary = obj(record.summary);
    const issues: string[] = [];
    const status = num(record.status);
    if (num(summary.n_plus_one) > 0) issues.push('n+1');
    if (num(summary.failed) > 0) issues.push('failed query');
    if (status >= 400) issues.push(`status ${status}`);
    if (queryCount(summary) >= 50) issues.push('50+ queries');
    if (num(record.duration_ms) >= SLOW_REQUEST_MS) issues.push('slow');
    if (str(record.exception) !== '') issues.push('exception');
    return issues;
}

const stamp = (startedAt: unknown): string => {
    const seconds = num(startedAt);
    return seconds > 0 ? new Date(seconds * 1000).toISOString() : '';
};

export function lensRow(record: LensRecord): LensRow {
    const summary = obj(record.summary);
    return {
        id: str(record.id),
        at: stamp(record.started_at),
        kind: str(record.kind),
        method: str(record.method),
        path: cut(String(redact(str(record.path))), 200),
        route: str(record.route),
        status: num(record.status),
        ms: Math.round(num(record.duration_ms) * 10) / 10,
        queries: queryCount(summary),
        n_plus_one: num(summary.n_plus_one),
        duplicates: num(summary.duplicates),
        failed_queries: num(summary.failed),
        issues: issuesOf(record)
    };
}

const glob = (pattern: string, value: string): boolean => {
    const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${source}$`, 'i').test(value);
};

/** `GET /orders` matches method and path; `/api/*` or `orders.index` match the path, the route URI or the route name. */
export function matchesRoute(record: LensRecord, route: string): boolean {
    const wanted = route.trim();
    if (wanted === '') return true;
    const path = str(record.path).split('?')[0] || '/';
    const uri = '/' + str(record.route_uri).replace(/^\/+/, '');
    const name = str(record.route);

    const spaced = wanted.match(/^([A-Za-z]+)\s+(.+)$/);
    if (spaced) {
        if (str(record.method).toUpperCase() !== spaced[1].toUpperCase()) return false;
        return matchesRoute(record, spaced[2]);
    }

    return (
        glob(wanted, path) ||
        glob('/' + wanted.replace(/^\/+/, ''), uri) ||
        glob(wanted, name) ||
        (!/[*?]/.test(wanted) && (path.includes(wanted) || name.includes(wanted)))
    );
}

export function lensRows(records: LensRecord[], options: LensListOptions = {}): LensRow[] {
    const limit = Math.min(Math.max(1, Math.floor(num(options.limit) || 20)), 100);
    const rows: LensRow[] = [];
    for (const record of sortLensRecords(records)) {
        if (options.kind && str(record.kind) !== options.kind) continue;
        if (options.route && !matchesRoute(record, options.route)) continue;
        if (options.issues && issuesOf(record).length === 0) continue;
        rows.push(lensRow(record));
        if (rows.length >= limit) break;
    }
    return rows;
}

// ---------------------------------------------------------------- redaction

const hit = (name: string, keys: string[]): boolean => {
    const lower = name.toLowerCase();
    return keys.some((key) => lower.includes(key));
};

const redactText = (value: string, keys: string[]): string =>
    value
        // "password": "x"
        .replace(/("([^"\\<>]+)"\s*:\s*)"(?:[^"\\]|\\.)*"/g, (m, head, key) => (hit(key, keys) ? `${head}"${REDACTED}"` : m))
        // 'password' => 'x' (var_export / print_r style)
        .replace(/('([^'\\]+)'\s*=>\s*)'(?:[^'\\]|\\.)*'/g, (m, head, key) => (hit(key, keys) ? `${head}'${REDACTED}'` : m))
        // password: x
        .replace(/^([ \t]*)([A-Za-z0-9_-]+)([ \t]*:[ \t]*)(\S.*)$/gm, (m, indent, key, colon) =>
            hit(key, keys) ? `${indent}${key}${colon}${REDACTED}` : m
        )
        // ?token=x&a=b
        .replace(/(^|[?&;\s])([^=&#\s"'<>?;]+)=([^&#\s"'<>]*)/g, (m, lead, key) =>
            hit(key, keys) ? `${lead}${key}=${REDACTED}` : m
        );

const isDumpTree = (value: Record<string, any>): boolean => (value.t === 'a' || value.t === 'o') && Array.isArray(value.k);

/** Redacts by key name, the way laradumps-core's Redact does, so the MCP never sends what lens:context would hide. */
export function redact(value: unknown, keys: string[] = REDACT_KEYS): unknown {
    if (typeof value === 'string') return redactText(value, keys);
    if (Array.isArray(value)) return value.map((item) => redact(item, keys));
    if (!value || typeof value !== 'object') return value;

    const record = value as Record<string, any>;
    if (isDumpTree(record)) {
        const object = record.t === 'o';
        return {
            ...record,
            k: record.k.map((pair: unknown) => {
                if (!Array.isArray(pair) || pair.length !== 2 || (typeof pair[0] !== 'string' && typeof pair[0] !== 'number'))
                    return pair;
                const name = object ? String(pair[0]).replace(/^[+#~-]+/, '') : String(pair[0]);
                return [pair[0], hit(name, keys) ? REDACTED : redact(pair[1], keys)];
            })
        };
    }

    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(record)) out[key] = hit(key, keys) ? REDACTED : redact(item, keys);
    return out;
}

// ---------------------------------------------------------------- digest

type Shape = {
    sql: string;
    connection: string;
    site: string;
    count: number;
    ms: number;
    max: number;
    distinct: Set<string>;
    failed: number;
};

const payloadsOf = (record: LensRecord): Record<string, any>[] =>
    Array.isArray(record.payloads) ? record.payloads.filter((p: unknown) => p && typeof p === 'object') : [];

/** Paths in the store are the container's; trims them to the part from the app's own folders on. */
export function relativePath(file: string, bases: string[] = []): string {
    const normalized = file.replace(/\\/g, '/');
    for (const base of bases) {
        const root = base.replace(/\\/g, '/').replace(/\/+$/, '');
        if (root !== '' && normalized.startsWith(root + '/')) return normalized.slice(root.length + 1);
    }
    const marker = normalized.search(/\/(app|routes|database|resources|config|tests|bootstrap|vendor|packages|modules|src)\//);
    return marker >= 0 ? normalized.slice(marker + 1) : normalized;
}

const where = (src: unknown, bases: string[]): string => {
    const source = obj(src);
    const file = str(source.file);
    if (file === '') return '';
    const line = str(source.line);
    return relativePath(file, bases) + (line ? `:${line}` : '');
};

/**
 * Eager loading hint for a lazy-loaded relation query: `… from "comments" where "comments"."post_id" in (…)` → `->with('comments')`,
 * `… from "users" where "users"."id" = ?` → `->with('user')`.
 */
export function suggestRelation(sql: string): string | null {
    const match = sql.match(/from\s+[`"[]?(\w+)[`"\]]?\s+where\s+(?:[`"[]?\w+[`"\]]?\.)?[`"[]?(\w+)[`"\]]?\s*(?:=|in\b)/i);
    if (!match) return null;
    const [, table, column] = match;
    const camel = (name: string) => name.replace(/_(\w)/g, (_m, c: string) => c.toUpperCase());
    if (column === 'id') {
        const singular = table.endsWith('ies') ? table.slice(0, -3) + 'y' : table.endsWith('s') ? table.slice(0, -1) : table;
        return `->with('${camel(singular)}')`;
    }
    return column.endsWith('_id') ? `->with('${camel(table)}')` : null;
}

export function queryShapes(record: LensRecord, bases: string[] = []): Shape[] {
    const shapes = new Map<string, Shape>();
    for (const payload of payloadsOf(record)) {
        if (payload.type !== 'queries') continue;
        const body = obj(payload.body);
        if (body.transaction !== undefined) continue;
        const query = obj(body.query);
        const sql = str(query.sql);
        const pattern = str(query.pattern) || sql;
        if (pattern === '') continue;
        const site = str(query.site) || where(payload.src, bases);
        const connection = str(body.connectionName);
        const key = `${connection}\0${pattern}\0${site}`;
        const shape = shapes.get(key) ?? { sql: pattern, connection, site, count: 0, ms: 0, max: 0, distinct: new Set<string>(), failed: 0 };
        shape.count++;
        shape.ms += num(query.time);
        shape.max = Math.max(shape.max, num(query.time));
        shape.distinct.add(sql);
        if (body.failed === true) shape.failed++;
        shapes.set(key, shape);
    }
    return [...shapes.values()].sort((a, b) => b.ms - a.ms || b.count - a.count);
}

const fmtMs = (ms: number): string => `${Math.round(ms * 100) / 100} ms`;

const fmtBytes = (bytes: number): string => (bytes >= 1048576 ? `${Math.round(bytes / 104857.6) / 10} MB` : `${Math.round(bytes / 1024)} KB`);

const inline = (value: unknown, max = 400): string => {
    if (value === undefined || value === null || value === '') return '';
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return cut(String(text).replace(/\s+/g, ' ').trim(), max);
};

function headerLines(record: LensRecord): string[] {
    const summary = obj(record.summary);
    const lines = [`# Lens · ${str(record.method)} ${redact(str(record.path))}`.trim()];
    const facts = [
        `request ${str(record.id)}`,
        `kind ${str(record.kind) || 'page'}`,
        `status ${num(record.status)}`,
        `${Math.round(num(record.duration_ms))} ms`,
        `${queryCount(summary)} queries in ${fmtMs(num(summary.query_ms) + num(summary.overflow_query_ms))}`
    ];
    if (num(record.memory) > 0) facts.push(`${fmtBytes(num(record.memory))} peak memory`);
    if (stamp(record.started_at)) facts.push(stamp(record.started_at));
    lines.push(facts.join(' · '));
    if (str(record.route) || str(record.action)) {
        lines.push(`Route: ${[str(record.route), str(record.route_uri) && '/' + str(record.route_uri).replace(/^\/+/, ''), str(record.action)].filter(Boolean).join(' · ')}`);
    }
    const auth = obj(record.auth);
    if (auth.id !== undefined || auth.label) lines.push(`User: ${str(auth.id)} (${str(auth.guard) || 'web'})`);
    const git = obj(record.git);
    if (git.branch || git.commit) lines.push(`Git: ${[str(git.branch), str(git.commit)].filter(Boolean).join(' @ ')}`);
    if (num(record.dropped) > 0 || num(summary.dropped) > 0) {
        lines.push(`Note: ${num(record.dropped) || num(summary.dropped)} items past the cap were counted but not kept.`);
    }
    return lines;
}

function exceptionLines(record: LensRecord, bases: string[]): string[] {
    const out: string[] = [];
    if (str(record.exception) !== '') out.push(`- ${inline(redact(str(record.exception)), 800)}`);
    for (const payload of payloadsOf(record)) {
        if (payload.type !== 'log_application') continue;
        const body = obj(payload.body);
        const level = str(body.level).toLowerCase();
        const exception = obj(body.exception);
        if (!ERROR_LEVELS.includes(level) && !exception.class) continue;
        const at = exception.file ? `${relativePath(str(exception.file), bases)}:${str(exception.line)}` : where(payload.src, bases);
        const head = exception.class ? `${str(exception.class)}: ` : '';
        out.push(`- [${level || 'error'}] ${head}${inline(redact(str(body.message)), 500)}${at ? ` (${at})` : ''}`);
        if (out.length >= MAX_LIST_ITEMS) break;
    }
    return out.length ? ['', '## Errors', ...out] : [];
}

function queryLines(record: LensRecord, bases: string[]): string[] {
    const shapes = queryShapes(record, bases);
    const summary = obj(record.summary);
    const overflow = Array.isArray(summary.overflow_shapes) ? summary.overflow_shapes : [];
    if (shapes.length === 0 && overflow.length === 0) return [];

    const out = ['', '## Queries'];
    const nPlusOne = shapes.filter((shape) => shape.distinct.size > 1);
    const duplicates = shapes.filter((shape) => shape.count > 1 && shape.distinct.size === 1);
    const slow = shapes.filter((shape) => shape.max >= SLOW_QUERY_MS);
    out.push(
        `${shapes.reduce((sum, shape) => sum + shape.count, 0)} kept, ${shapes.length} shapes · N+1: ${nPlusOne.length} · duplicated: ${duplicates.length} · slow (≥${SLOW_QUERY_MS} ms): ${slow.length} · failed: ${shapes.reduce((sum, shape) => sum + shape.failed, 0)}`
    );

    const ordered = [...nPlusOne, ...shapes.filter((shape) => !nPlusOne.includes(shape))];
    for (const shape of ordered.slice(0, MAX_SHAPES)) {
        const flags = [
            shape.distinct.size > 1 ? 'N+1' : '',
            shape.count > 1 && shape.distinct.size === 1 ? 'duplicated' : '',
            slow.includes(shape) ? 'slow' : '',
            shape.failed > 0 ? 'failed' : ''
        ].filter(Boolean);
        out.push('', `### ×${shape.count} · ${fmtMs(shape.ms)}${flags.length ? ' · ' + flags.join(', ') : ''}`);
        if (shape.site) out.push(shape.site);
        if (shape.distinct.size > 1) {
            const hint = suggestRelation(shape.sql);
            if (hint) out.push(`Hint: eager load with ${hint}.`);
        }
        out.push('```sql', String(redact(cut(shape.sql, MAX_SQL_CHARS))), '```');
    }
    if (ordered.length > MAX_SHAPES) out.push('', `… ${ordered.length - MAX_SHAPES} more shapes.`);

    for (const shape of overflow.slice(0, 5)) {
        const item = obj(shape);
        out.push('', `### ×${num(item.count)} · ${fmtMs(num(item.ms))} · past the cap (counted, not kept)`, '```sql', String(redact(cut(str(item.sql), MAX_SQL_CHARS))), '```');
    }
    return out;
}

function failedQueryLines(record: LensRecord, bases: string[]): string[] {
    const out: string[] = [];
    for (const payload of payloadsOf(record)) {
        if (payload.type !== 'queries') continue;
        const body = obj(payload.body);
        if (body.failed !== true) continue;
        const sql = str(obj(body.query).sql);
        out.push(`- ${inline(redact(str(body.error)), 400) || 'failed'}${where(payload.src, bases) ? ` (${where(payload.src, bases)})` : ''}: \`${inline(redact(cut(sql, 200)))}\``);
        if (out.length >= 5) break;
    }
    return out.length ? ['', '## Failed queries', ...out] : [];
}

function itemLines(record: LensRecord, type: string, title: string, render: (body: Record<string, any>) => string): string[] {
    const out: string[] = [];
    let total = 0;
    for (const payload of payloadsOf(record)) {
        if (payload.type !== type) continue;
        total++;
        if (out.length < MAX_LIST_ITEMS) out.push(`- ${render(obj(redact(payload.body)))}`);
    }
    if (total === 0) return [];
    if (total > out.length) out.push(`- … ${total - out.length} more`);
    return ['', `## ${title}`, ...out];
}

function logLines(record: LensRecord, bases: string[]): string[] {
    const out: string[] = [];
    let total = 0;
    for (const payload of payloadsOf(record)) {
        if (payload.type !== 'log_application') continue;
        const body = obj(payload.body);
        if (ERROR_LEVELS.includes(str(body.level).toLowerCase()) || obj(body.exception).class) continue;
        total++;
        if (out.length < MAX_LIST_ITEMS) {
            const at = where(payload.src, bases);
            out.push(`- [${str(body.level) || 'log'}] ${inline(redact(str(body.message)), 300)}${at ? ` (${at})` : ''}`);
        }
    }
    if (total === 0) return [];
    if (total > out.length) out.push(`- … ${total - out.length} more`);
    return ['', '## Logs', ...out];
}

function dumpLines(record: LensRecord, bases: string[]): string[] {
    const skip = new Set(['queries', 'log_application', 'jobs', 'mail', 'mailable', 'http', 'lens_screen', 'livewire_state', 'brain', 'profiler']);
    const out: string[] = [];
    let total = 0;
    for (const payload of payloadsOf(record)) {
        const type = str(payload.type);
        if (skip.has(type)) continue;
        total++;
        if (out.length < MAX_LIST_ITEMS) {
            const at = where(payload.src, bases);
            const frames = Array.isArray(payload.snippet) ? payload.snippet.slice(1) : [];
            const calls = traceLines(frames, (file) => relativePath(file, bases)).slice(0, 10);
            const value = type === 'trace' ? [] : [inline(redact(payload.body), 300)];
            out.push(`- ${type}${at ? ` (${at})` : ''}: ${[...value, ...(calls.length ? [`called from ${calls.join(' < ')}`] : [])].join(' ')}`);
        }
    }
    if (total === 0) return [];
    if (total > out.length) out.push(`- … ${total - out.length} more`);
    return ['', '## Dumps', ...out];
}

function profileLines(record: LensRecord, bases: string[]): string[] {
    const payload = payloadsOf(record).find((item) => item.type === 'profiler');
    if (!payload) return [];
    const body = obj(payload.body);
    const head = [`Total ${fmtMs(num(body.total_duration_ms))}`];
    if (body.overhead_ms) head.push(`Lens excluded ${fmtMs(num(body.overhead_ms))}`);
    const byType = Object.entries(obj(obj(body.summary).by_type))
        .map(([type, info]) => [type, num(obj(info).total_duration_ms), num(obj(info).count)] as const)
        .sort((a, b) => b[1] - a[1])
        .map(([type, ms, count]) => `${type} ${fmtMs(ms)} (${count})`);
    const selfMs = (entry: Record<string, any>) => num(entry.self_duration_ms ?? entry.duration_ms);
    const entries = (Array.isArray(body.entries) ? body.entries : []).map(obj).filter((entry) => entry.duration_ms != null);
    const slowest = [...entries]
        .sort((a, b) => selfMs(b) - selfMs(a))
        .slice(0, 8)
        .map((entry) => {
            const origin = obj(entry.origin);
            const at = str(origin.file) ? ` (${relativePath(str(origin.file), bases)}:${str(origin.line)})` : '';
            return `- ${str(entry.type)} ${inline(redact(str(entry.name)), 160)}: self ${fmtMs(selfMs(entry))}${at}`;
        });
    return ['', '## Profile', head.join(' · '), ...(byType.length ? [`By type: ${byType.join(', ')}`] : []), ...slowest];
}

function timelineLines(record: LensRecord): string[] {
    const timeline = Array.isArray(record.timeline) ? record.timeline : [];
    if (timeline.length === 0) return [];
    const out = timeline.slice(0, 12).map((entry: unknown) => {
        const item = obj(entry);
        return `- ${str(item.label)}: +${Math.round(num(item.start))} ms, ${fmtMs(num(item.ms))}`;
    });
    return ['', '## Timeline', ...out];
}

/** A Markdown digest of one request: what an AI needs to explain or fix it, redacted and capped. */
export function lensDigest(record: LensRecord, options: { bases?: string[]; maxChars?: number } = {}): string {
    const bases = options.bases ?? [];
    const maxChars = options.maxChars ?? MAX_DIGEST_CHARS;
    const issues = issuesOf(record);

    const lines = [
        ...headerLines(record),
        ...(issues.length ? [`Issues: ${issues.join(', ')}`] : []),
        ...exceptionLines(record, bases),
        ...failedQueryLines(record, bases),
        ...queryLines(record, bases),
        ...profileLines(record, bases),
        ...itemLines(record, 'http', 'Outgoing HTTP', (body) =>
            [str(body.method), inline(body.url, 200), body.status ? `→ ${str(body.status)}` : '', body.duration ? fmtMs(num(body.duration)) : '']
                .filter(Boolean)
                .join(' ')
        ),
        ...itemLines(record, 'jobs', 'Jobs', (body) => [str(body.name) || str(body.job) || inline(body, 120), str(body.status)].filter(Boolean).join(' · ')),
        ...itemLines(record, 'mail', 'Mail', (body) => inline(body.subject || body.mailable || body, 200)),
        ...logLines(record, bases),
        ...dumpLines(record, bases),
        ...timelineLines(record),
        '',
        `Full context: php artisan lens:context ${str(record.id)}`
    ];

    const text = lines.join('\n');
    if (text.length <= maxChars) return text;
    const footer = `\n\n… cut at ${maxChars} characters. Full context: php artisan lens:context ${str(record.id)}`;
    return text.slice(0, maxChars - footer.length) + footer;
}
