import type { IdeHandle } from '@ui/types/IdeHandle';
import { isDumpTree } from '../ui/utils/dumpTree.ts';
import type { RequestRecord } from './request-tree';

export type WebhookMeta = {
    id?: string;
    path?: string;
    query?: Record<string, unknown>;
    source_ip?: string;
};

export type WebhookReplayResult = {
    ok: boolean;
    status: number | null;
    statusText: string;
    durationMs: number;
    targetUrl: string;
    responseHeaders: Record<string, string>;
    responseBody: string;
    error?: string;
    resigned?: string[];
};

export type HttpCall = {
    id: string;
    requestId: string;
    at: number | null;
    method: string;
    url: string;
    host: string;
    path: string;
    requestType: string;
    status: number | null;
    ok: boolean | null;
    real: boolean;
    durationMs: number | null;
    connectMs: number | null;
    requestSize: number | null;
    responseSize: number | null;
    requestHeaders: unknown;
    requestData: unknown;
    requestBody: unknown;
    responseHeaders: unknown;
    responseBody: unknown;
    cookies: unknown;
    ideHandle?: IdeHandle;
    label: string;
    relatedJob: { job_id?: string; display_name?: string } | null;
    originProjectId?: string;
    originProjectName?: string;
    webhook?: WebhookMeta | null;
};

const parseUrl = (raw: string): { host: string; path: string } => {
    try {
        const parsed = new URL(raw);
        return { host: parsed.host, path: parsed.pathname + parsed.search };
    } catch {
        return { host: '', path: raw };
    }
};

const toMs = (seconds: unknown): number | null =>
    typeof seconds === 'number' && Number.isFinite(seconds) ? seconds * 1000 : null;

const toBytes = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const timestampOf = (item: Record<string, any>): number | null => {
    if (typeof item.sent_at === 'number' && Number.isFinite(item.sent_at)) return item.sent_at;
    if (item.date_time) {
        const ms = new Date(item.date_time).getTime();
        if (Number.isFinite(ms)) return ms / 1000;
    }
    return null;
};

export const hasHttpValue = (value: unknown): boolean => {
    if (value === null || value === undefined || value === '') return false;
    if (isDumpTree(value)) {
        const ld = value.ld as { n?: number } | undefined;
        return typeof ld?.n !== 'number' || ld.n > 0;
    }
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
};

export const formatHttpMs = (ms: number | null): string => {
    if (ms === null) return 'pending';
    if (ms < 1) return `${Math.round(ms * 1000)}μs`;
    if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
    return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)}ms`;
};

export const formatHttpBytes = (bytes: number | null): string => {
    if (bytes === null) return '';
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
};

export function pairHttpCalls(items: readonly Record<string, any>[]): HttpCall[] {
    const calls: HttpCall[] = [];
    const byCallId = new Map<string, HttpCall>();
    const pendingByKey = new Map<string, HttpCall[]>();

    for (const item of items) {
        const body = (item.http && typeof item.http === 'object' ? item.http : null) as Record<string, any> | null;
        if (!body) continue;

        const requestId = String(item.request_id ?? '');
        const method = String(body.method ?? 'GET').toUpperCase();
        const url = String(body.url ?? '');
        const { host, path } = parseUrl(url);
        const callId = typeof body.call_id === 'string' && body.call_id ? body.call_id : null;
        const phase = body.phase === 'response' ? 'response' : 'request';
        const fifoKey = `${requestId}\0${method}\0${url}`;
        const ideHandle = item.ide_handle?.real_path ? (item.ide_handle as IdeHandle) : undefined;
        const label = String(item.with_label?.label ?? '');
        const relatedJob = item.related_job && typeof item.related_job === 'object' ? item.related_job : null;
        const webhook = body.webhook && typeof body.webhook === 'object' ? (body.webhook as WebhookMeta) : null;
        const origin =
            item.origin && typeof item.origin === 'object' && item.origin.kind === 'remote'
                ? (item.origin as { project_id?: unknown; project_name?: unknown })
                : null;
        const originProjectId = typeof origin?.project_id === 'string' ? origin.project_id : undefined;
        const originProjectName = typeof origin?.project_name === 'string' ? origin.project_name : undefined;

        if (phase === 'response') {
            let match = callId ? byCallId.get(callId) : undefined;
            if (!match) {
                const queue = pendingByKey.get(fifoKey);
                match = queue?.shift();
            }

            if (match) {
                match.status = typeof body.status === 'number' ? body.status : null;
                match.ok = typeof body.ok === 'boolean' ? body.ok : null;
                match.real = body.real !== false;
                match.durationMs = toMs(body.duration);
                match.connectMs = toMs(body.connect_time);
                match.requestSize = toBytes(body.request_size);
                match.responseSize = toBytes(body.size);
                match.responseHeaders = body.headers ?? null;
                match.responseBody = body.body ?? null;
                match.cookies = body.cookies ?? null;
                if (!match.ideHandle && ideHandle) match.ideHandle = ideHandle;
                if (!match.label && label) match.label = label;
                if (!match.at) match.at = timestampOf(item);
                continue;
            }

            const entry: HttpCall = {
                id: callId ?? String(item.id ?? calls.length),
                requestId,
                at: timestampOf(item),
                method,
                url,
                host,
                path,
                requestType: '',
                status: typeof body.status === 'number' ? body.status : null,
                ok: typeof body.ok === 'boolean' ? body.ok : null,
                real: body.real !== false,
                durationMs: toMs(body.duration),
                connectMs: toMs(body.connect_time),
                requestSize: toBytes(body.request_size),
                responseSize: toBytes(body.size),
                requestHeaders: null,
                requestData: null,
                requestBody: null,
                responseHeaders: body.headers ?? null,
                responseBody: body.body ?? null,
                cookies: body.cookies ?? null,
                ideHandle,
                label,
                relatedJob,
                originProjectId,
                originProjectName,
                webhook
            };
            calls.push(entry);
            if (callId) byCallId.set(callId, entry);
            continue;
        }

        const entry: HttpCall = {
            id: callId ?? String(item.id ?? calls.length),
            requestId,
            at: timestampOf(item),
            method,
            url,
            host,
            path,
            requestType: String(body.type ?? 'Form'),
            status: null,
            ok: null,
            real: true,
            durationMs: null,
            connectMs: null,
            requestSize: toBytes(body.request_size),
            responseSize: null,
            requestHeaders: body.headers ?? null,
            requestData: body.data ?? null,
            requestBody: body.body ?? null,
            responseHeaders: null,
            responseBody: null,
            cookies: null,
            ideHandle,
            label,
            relatedJob,
            originProjectId,
            originProjectName,
            webhook
        };

        calls.push(entry);
        if (callId) byCallId.set(callId, entry);
        const queue = pendingByKey.get(fifoKey) ?? [];
        queue.push(entry);
        pendingByKey.set(fifoKey, queue);
    }

    return calls;
}

const shellEscape = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

export function buildCurlCommand(call: HttpCall): string {
    const parts = ['curl', '-X', call.method, shellEscape(call.url)];
    if (typeof call.requestBody === 'string' && call.requestBody !== '') {
        parts.push('--data-raw', shellEscape(call.requestBody));
    }
    return parts.join(' ');
}

export function httpRequestsOf(items: readonly Record<string, any>[]) {
    const calls = pairHttpCalls(items);
    const records = new Map<string, RequestRecord>();
    const byRequest = new Map<string, Record<string, any>[]>();
    const counts: Record<string, { http: number }> = {};
    const failed = new Set<string>();

    for (const item of items) {
        const id = String(item.request_id || 'unknown');
        if (!records.has(id)) {
            const relatedJob = item.related_job && typeof item.related_job === 'object' ? item.related_job : null;
            const body = (item.http && typeof item.http === 'object' ? item.http : null) as Record<string, any> | null;
            const webhook = body?.webhook && typeof body.webhook === 'object' ? (body.webhook as WebhookMeta) : null;
            const originName =
                item.origin && typeof item.origin === 'object' && typeof item.origin.project_name === 'string'
                    ? item.origin.project_name
                    : '';
            const webhookPath = webhook ? `${webhook.path || '/'}${originName ? ` (${originName})` : ''}` : null;
            records.set(id, {
                id,
                kind: relatedJob ? 'job' : 'page',
                method: relatedJob ? 'JOB' : webhook ? 'HOOK' : 'HTTP',
                path: relatedJob
                    ? String(relatedJob.display_name || 'Job')
                    : webhookPath
                      ? webhookPath
                      : id === 'unknown'
                        ? 'App'
                        : id,
                route: null,
                status: 0,
                duration_ms: 0,
                started_at: timestampOf(item) ?? 0,
                dropped: 0
            });
            byRequest.set(id, []);
            counts[id] = { http: 0 };
        }
        byRequest.get(id)!.push(item);
    }

    for (const call of calls) {
        const id = call.requestId || 'unknown';
        const record = records.get(id);
        if (!record) continue;
        counts[id].http++;
        if (call.durationMs !== null) record.duration_ms += call.durationMs;
        if (call.status !== null && call.status >= 400) failed.add(id);
    }

    return { requests: [...records.values()], byRequest, counts, failed, calls };
}
