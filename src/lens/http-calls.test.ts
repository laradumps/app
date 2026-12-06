import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCurlCommand, formatHttpBytes, formatHttpMs, httpRequestsOf, pairHttpCalls } from './http-calls.ts';

test('pairs request and response payloads by call_id and converts curl seconds to ms', () => {
    const calls = pairHttpCalls([
        {
            id: 'p1',
            request_id: 'req_1',
            sent_at: 100,
            ide_handle: { real_path: '/app/Stripe.php', class_name: 'Stripe.php', line: '42' },
            http: {
                call_id: 'c1',
                phase: 'request',
                method: 'POST',
                url: 'https://api.stripe.com/v1/charges',
                type: 'Form',
                headers: { Authorization: '••••' },
                data: { amount: 100 },
                body: 'amount=100'
            }
        },
        {
            id: 'p2',
            request_id: 'req_1',
            sent_at: 100.3,
            http: {
                call_id: 'c1',
                phase: 'response',
                method: 'POST',
                url: 'https://api.stripe.com/v1/charges',
                status: 201,
                ok: true,
                real: true,
                headers: { 'content-type': 'application/json' },
                body: { id: 'ch_1' },
                cookies: [],
                size: 2048,
                connect_time: 0.04,
                duration: 0.312,
                request_size: 512
            }
        }
    ]);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].status, 201);
    assert.equal(calls[0].host, 'api.stripe.com');
    assert.equal(calls[0].path, '/v1/charges');
    assert.equal(Math.round(calls[0].durationMs!), 312);
    assert.equal(Math.round(calls[0].connectMs!), 40);
    assert.equal(calls[0].responseSize, 2048);
    assert.equal(calls[0].ideHandle?.real_path, '/app/Stripe.php');
});

test('falls back to FIFO pairing without call_id and marks fake responses', () => {
    const calls = pairHttpCalls([
        { id: '1', request_id: 'r1', http: { phase: 'request', method: 'GET', url: 'https://example.test/a', type: 'Form' } },
        { id: '2', request_id: 'r1', http: { phase: 'request', method: 'GET', url: 'https://example.test/a', type: 'Form' } },
        { id: '3', request_id: 'r1', http: { phase: 'response', method: 'GET', url: 'https://example.test/a', status: 200, ok: true, real: false } },
        { id: '4', request_id: 'r1', http: { phase: 'request', method: 'PUT', url: 'https://example.test/b', type: 'Json' } }
    ]);

    assert.equal(calls.length, 3);
    assert.equal(calls[0].status, 200);
    assert.equal(calls[0].real, false);
    assert.equal(calls[1].status, null);
    assert.equal(calls[2].method, 'PUT');
    assert.equal(calls[2].status, null);
});

test('httpRequestsOf groups payloads by request_id and tracks call counts and failures', () => {
    const grouped = httpRequestsOf([
        { id: '1', request_id: 'r1', sent_at: 10, http: { call_id: 'a', phase: 'request', method: 'GET', url: 'https://a.test/1' } },
        { id: '2', request_id: 'r1', sent_at: 10.2, http: { call_id: 'a', phase: 'response', method: 'GET', url: 'https://a.test/1', status: 422, ok: false, real: true, duration: 0.2 } },
        { id: '3', request_id: 'r2', sent_at: 20, related_job: { job_id: 'j1', display_name: 'SyncJob' }, http: { call_id: 'b', phase: 'request', method: 'POST', url: 'https://b.test/2' } }
    ]);

    assert.equal(grouped.requests.length, 2);
    assert.deepEqual(grouped.counts, { r1: { http: 1 }, r2: { http: 1 } });
    assert.equal(grouped.failed.has('r1'), true);
    assert.equal(grouped.failed.has('r2'), false);
    assert.equal(grouped.requests[1].kind, 'job');
    assert.equal(grouped.requests[1].path, 'SyncJob');
});

test('formats durations, byte sizes and curl command', () => {
    assert.equal(formatHttpMs(null), 'pending');
    assert.equal(formatHttpMs(0.45), '450μs');
    assert.equal(formatHttpMs(42.3), '42ms');
    assert.equal(formatHttpMs(1250), '1.25s');
    assert.equal(formatHttpBytes(500), '500 B');
    assert.equal(formatHttpBytes(2048), '2.0 KB');
    const curl = buildCurlCommand({
        id: '1',
        requestId: 'r1',
        at: null,
        method: 'POST',
        url: 'https://example.test/items',
        host: 'example.test',
        path: '/items',
        requestType: 'Json',
        status: 200,
        ok: true,
        real: true,
        durationMs: null,
        connectMs: null,
        requestSize: null,
        responseSize: null,
        requestHeaders: null,
        requestData: null,
        requestBody: '{"a":1}',
        responseHeaders: null,
        responseBody: null,
        cookies: null,
        label: '',
        relatedJob: null
    });
    assert.equal(curl, "curl -X POST 'https://example.test/items' --data-raw '{\"a\":1}'");
});

test('extracts remote origin and webhook metadata for cloud webhook payloads', () => {
    const items = [
        {
            id: '01wh1',
            request_id: '01wh1',
            sent_at: 200,
            origin: { kind: 'remote', project_id: 'proj_1', project_name: 'Billing' },
            http: {
                call_id: '01wh1',
                phase: 'request',
                method: 'POST',
                url: 'https://cloud.test/v1/webhooks/in/wh_abc/stripe?live=1',
                type: 'Webhook',
                headers: { 'stripe-signature': 't=1,v1=sig' },
                data: { type: 'invoice.paid' },
                body: '{"type":"invoice.paid"}',
                request_size: 24,
                webhook: { id: 'wh_abc', path: '/stripe', query: { live: '1' }, source_ip: '54.187.205.235' }
            }
        }
    ];

    const grouped = httpRequestsOf(items);
    assert.equal(grouped.calls.length, 1);
    assert.equal(grouped.calls[0].originProjectId, 'proj_1');
    assert.equal(grouped.calls[0].originProjectName, 'Billing');
    assert.equal(grouped.calls[0].requestSize, 24);
    assert.equal(grouped.calls[0].webhook?.path, '/stripe');
    assert.equal(grouped.requests[0].method, 'HOOK');
    assert.equal(grouped.requests[0].path, '/stripe (Billing)');
});
