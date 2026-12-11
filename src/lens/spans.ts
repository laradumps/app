export type Phase = { label: string; start: number; ms: number };

export type SpanKind = 'query' | 'http' | 'cache' | 'mail' | 'event' | 'view' | 'notification' | 'custom';

export type Span = {
    id: number;
    kind: SpanKind;
    label: string;
    t: number;
    d: number;
    status: 'ok' | 'warn' | 'err';
    phase: string | null;
    source: string;
    group: string;
    detail: Record<string, unknown>;
};

export type SpanRecord = { payloads?: any[]; started_at?: number; timeline?: Phase[] };

export const SPAN_KINDS: SpanKind[] = ['custom', 'query', 'http', 'cache', 'event', 'view', 'mail', 'notification'];

export const SPAN_KIND_LABEL: Record<SpanKind, string> = {
    query: 'SQL',
    http: 'HTTP',
    cache: 'Cache',
    event: 'Events',
    view: 'Views',
    mail: 'Mail',
    notification: 'Notify',
    custom: 'Spans'
};

export const SPAN_KIND_TAB: Record<SpanKind, string> = {
    query: 'queries',
    http: 'http',
    cache: 'queries',
    event: 'inspect',
    view: 'inspect',
    mail: 'mail',
    notification: 'mail',
    custom: 'timeline'
};

const SCREEN_KIND: Record<string, SpanKind> = { events: 'event', views: 'view', notifications: 'notification' };

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const sourceOf = (p: any): string =>
    p?.src?.file ? `${String(p.src.file).split(/[\\/]/).pop()}:${p.src.line ?? ''}` : '';

const bare = (name: string) => name.replace(/[`"[\]]/g, '').replace(/^.*\./, '');

export function shortSql(sql: string, max = 64): string {
    const text = sql.replace(/\s+/g, ' ').trim();
    const joins = (text.match(/\bjoin\b/gi) ?? []).length;
    const tail = joins > 0 ? ` +${joins} join` : '';
    let match: RegExpExecArray | null;
    let short = text;
    if ((match = /^select\b.*?\bfrom\s+([`"[\]\w.]+)/i.exec(text))) {
        const column = /\bwhere\s+([`"[\]\w.]+)\s*(?:=|<|>|!|\bin\b|\bis\b|\blike\b|\bbetween\b)/i.exec(text);
        short = `select ${bare(match[1])}${column ? ` where ${bare(column[1])}` : ''}${tail}`;
    } else if ((match = /^insert\s+(?:ignore\s+)?into\s+([`"[\]\w.]+)/i.exec(text))) short = `insert ${bare(match[1])}`;
    else if ((match = /^update\s+([`"[\]\w.]+)/i.exec(text))) short = `update ${bare(match[1])}`;
    else if ((match = /^delete\s+from\s+([`"[\]\w.]+)/i.exec(text))) short = `delete ${bare(match[1])}`;
    return short.length > max ? `${short.slice(0, max - 1)}…` : short;
}

export function originLead(phases: readonly Phase[] | undefined): number {
    return phases?.find((phase) => phase.label === 'Routing')?.start ?? 0;
}

export function phaseAt(phases: readonly Phase[] | undefined, t: number): string | null {
    let found: string | null = null;
    for (const phase of phases ?? []) {
        if (phase.label && t >= phase.start && t <= phase.start + phase.ms) found = phase.label;
    }
    return found;
}

export function buildSpans(record: SpanRecord | null | undefined, slowMs: number): Span[] {
    if (!record) return [];
    const phases = record.timeline ?? [];
    const lead = originLead(phases);
    const startedMs = (record.started_at ?? 0) * 1000;
    const wall = (p: any): number | null => {
        const offset = num(p?.t);
        if (offset !== null) return offset;
        const value = num(p?.at);
        return value === null || startedMs === 0 ? null : Math.max(0, value - startedMs + lead);
    };
    const spans: Span[] = [];
    const push = (span: Omit<Span, 'id' | 'phase'>) => {
        const t = Math.max(0, span.t);
        spans.push({ ...span, t, id: spans.length, phase: phaseAt(phases, t) });
    };

    for (const p of record.payloads ?? []) {
        const body = p?.body ?? {};
        if (p?.type === 'queries' && !body.transaction) {
            const sql = String(body.query?.sql ?? '');
            const time = num(body.query?.time) ?? 0;
            const end = wall(p);
            if (end === null || !sql) continue;
            push({
                kind: 'query',
                label: shortSql(sql),
                t: end - time,
                d: time,
                status: time >= slowMs ? 'warn' : 'ok',
                source: sourceOf(p),
                group: String(body.query?.pattern ?? sql),
                detail: {
                    sql,
                    pattern: body.query?.pattern ?? null,
                    connection: body.query?.connection ?? null,
                    eloquent: body.query?.eloquent === true
                }
            });
        } else if (p?.type === 'http') {
            const seconds = num(body.duration);
            const end = wall(p);
            if (seconds === null || end === null) continue;
            const d = seconds * 1000;
            const status = num(body.status);
            push({
                kind: 'http',
                label: `${body.method ?? 'HTTP'} ${body.url ?? ''}`.trim(),
                t: end - d,
                d,
                status: status !== null && status >= 400 ? 'err' : 'ok',
                source: sourceOf(p),
                group: `${body.method ?? ''} ${body.url ?? ''}`,
                detail: {
                    method: body.method ?? null,
                    url: body.url ?? null,
                    status,
                    size: num(body.size),
                    callId: body.call_id ?? null
                }
            });
        } else if (p?.type === 'cache') {
            const t = wall(p);
            if (t === null) continue;
            push({
                kind: 'cache',
                label: `${body.op ?? 'cache'} ${body.key ?? ''}`.trim(),
                t,
                d: 0,
                status: body.op === 'missed' ? 'warn' : 'ok',
                source: sourceOf(p),
                group: String(body.key ?? ''),
                detail: {
                    op: body.op ?? null,
                    key: body.key ?? null,
                    store: body.store ?? null,
                    expiration: body.expiration ?? null
                }
            });
        } else if (p?.type === 'mail') {
            const t = wall(p);
            if (t === null) continue;
            push({
                kind: 'mail',
                label: String(body.subject ?? 'Mail'),
                t,
                d: 0,
                status: 'ok',
                source: sourceOf(p),
                group: String(body.subject ?? ''),
                detail: { subject: body.subject ?? null, to: body.to ?? null }
            });
        } else if (p?.type === 'lens_span') {
            const d = num(body.duration) ?? 0;
            const end = wall(p);
            if (end === null) continue;
            push({
                kind: 'custom',
                label: String(body.label ?? 'Span'),
                t: end - d,
                d,
                status: 'ok',
                source: sourceOf(p),
                group: String(body.label ?? ''),
                detail: { label: body.label ?? null }
            });
        } else if (p?.type === 'lens_screen' && SCREEN_KIND[body.id]) {
            const kind = SCREEN_KIND[body.id];
            for (const block of body.blocks ?? []) {
                if (block.kind !== 'table') continue;
                for (const row of block.rows ?? []) {
                    const at = num(row.at);
                    const t = at ?? lead + (num(row.duration) ?? 0);
                    const cells = (row.cells ?? []).map((c: unknown) => String(c ?? ''));
                    push({
                        kind,
                        label: cells[kind === 'notification' ? 1 : 0] || kind,
                        t,
                        d: 0,
                        status: 'ok',
                        source: '',
                        group: cells[0] ?? '',
                        detail: { cells, columns: block.columns ?? [], detail: row.detail ?? null, exact: at !== null }
                    });
                }
            }
        }
    }

    return spans.sort((a, b) => a.t - b.t || a.id - b.id).map((span, index) => ({ ...span, id: index }));
}

export function kindTotals(spans: readonly Span[]): Record<SpanKind, number> {
    const totals = Object.fromEntries(SPAN_KINDS.map((kind) => [kind, 0])) as Record<SpanKind, number>;
    for (const span of spans) totals[span.kind] += span.d;
    return totals;
}

export type Related = { label: string; hint: string; spanId?: number; tab?: string };

export function relatedOf(span: Span, spans: readonly Span[]): Related[] {
    const related: Related[] = [];
    const same = spans.filter(
        (other) => other.kind === span.kind && other.group === span.group && other.id !== span.id
    );
    if (same.length) {
        const total = same.reduce((sum, other) => sum + other.d, 0) + span.d;
        const noun = span.kind === 'query' ? 'same query' : span.kind === 'cache' ? 'same key' : 'same target';
        related.push({
            label: `${same.length + 1}× ${noun}${total > 0 ? `, ${total.toFixed(total < 10 ? 1 : 0)} ms in total` : ''}`,
            hint: 'next one',
            spanId: (same.find((other) => other.id > span.id) ?? same[0]).id
        });
    }
    const before = spans[span.id - 1];
    const after = spans[span.id + 1];
    if (before) related.push({ label: before.label, hint: 'before', spanId: before.id });
    if (after) related.push({ label: after.label, hint: 'after', spanId: after.id });
    if (span.kind !== 'custom')
        related.push({ label: `Open ${SPAN_KIND_LABEL[span.kind]} tab`, hint: 'tab', tab: SPAN_KIND_TAB[span.kind] });
    return related;
}

export function filterSpans(spans: readonly Span[], kinds: ReadonlySet<SpanKind>, query: string): Span[] {
    const needle = query.trim().toLowerCase();
    return spans.filter((span) => {
        if (kinds.size > 0 && !kinds.has(span.kind)) return false;
        if (!needle) return true;
        return `${span.label} ${span.source} ${span.group}`.toLowerCase().includes(needle);
    });
}

const repeatKey = (span: Span) => `${span.kind}\0${span.kind === 'query' ? span.group : span.label}`;

export function collapseRepeats(
    spans: Span[],
    small: number,
    window: number,
    expanded: Set<number> = new Set()
): Array<Span | Span[]> {
    const items: Span[][] = [];
    const open = new Map<string, Span[]>();
    const opened = new Set<string>();
    for (const span of spans) {
        const key = repeatKey(span);
        if (expanded.has(span.id)) opened.add(key);
        const list = open.get(key);
        const last = list?.[list.length - 1];
        if (opened.has(key)) {
            items.push([span]);
            continue;
        }
        if (list && last && span.d <= small && last.d <= small && span.t - (last.t + last.d) <= window) {
            list.push(span);
            continue;
        }
        const fresh = [span];
        open.set(key, fresh);
        items.push(fresh);
    }
    return items.map((list) => (list.length > 1 ? list : list[0]));
}

const middle = (text: string, max: number) => {
    if (text.length <= max) return text;
    const tail = /[^:./\\]+$/.exec(text)?.[0] ?? '';
    const keep = tail.length > 0 && tail.length <= max - 8 ? tail.length + 1 : Math.floor(max / 2);
    return `${text.slice(0, max - keep - 1)}…${text.slice(-keep)}`;
};

export function spanName(span: Span): { verb: string; name: string } {
    if (span.kind === 'query') {
        const [verb, ...rest] = span.label
            .split(' where ')[0]
            .replace(/ \+\d+ join$/, '')
            .split(' ');
        return { verb, name: rest.join(' ') };
    }
    if (span.kind === 'cache') {
        const key = String(span.detail.key ?? span.group);
        return { verb: String(span.detail.op ?? ''), name: middle(key, 22) };
    }
    if (span.kind === 'event') return { verb: '', name: span.label.split('\\').pop() || span.label };
    if (span.kind === 'http')
        return {
            verb: String(span.detail.method ?? ''),
            name: String(span.detail.url ?? span.label).replace(/^https?:\/\//, '')
        };
    return { verb: '', name: span.label };
}
