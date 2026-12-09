import assert from 'node:assert/strict';
import test from 'node:test';
import { collectInertia, readPage, type InertiaEntry } from './inertia-collector.ts';

const fakeDocument = () => {
    const listeners: Record<string, ((event: unknown) => void)[]> = {};
    return {
        addEventListener: (name: string, fn: (event: unknown) => void) => (listeners[name] ??= []).push(fn),
        fire: (name: string, detail: unknown) => (listeners[`inertia:${name}`] ?? []).forEach((fn) => fn({ detail }))
    };
};

const page = (component: string, url: string, props: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    component,
    url,
    version: 'v1',
    props,
    ...extra
});

test('readPage accepts a page object or its JSON and rejects anything else', () => {
    assert.equal(readPage('{"component":"Home","props":{}}')?.component, 'Home');
    assert.equal(readPage({ component: 'Home' })?.component, 'Home');
    assert.equal(readPage('0123456789abcdef'), null);
    assert.equal(readPage({ props: {} }), null);
});

test('the first page becomes a load entry with the request of the page and prop sizes', () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    const collector = collectInertia(doc, (entry) => seen.push(entry));

    collector.load(JSON.stringify(page('Dashboard', '/dashboard', { user: { id: 1 }, flash: null })), 'req1');

    assert.equal(seen.length, 1);
    assert.equal(seen[0].kind, 'load');
    assert.equal(seen[0].request, 'req1');
    assert.equal(seen[0].component, 'Dashboard');
    assert.equal(seen[0].method, 'GET');
    assert.deepEqual(seen[0].sizes, { user: 8, flash: 4 });
    assert.equal(seen[0].size, 12);
    assert.deepEqual(seen[0].changes, {});
});

test('a visit pairs its page with the response request id, timing and the changes since the same component', () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    const collector = collectInertia(doc, (entry) => seen.push(entry));
    collector.load(page('Orders', '/orders', { page: 1, total: 10 }), 'req1');

    const visit = { url: new URL('http://app.test/orders?page=2'), method: 'get', only: [], except: [], preserveState: true };
    doc.fire('start', { visit });
    collector.response('req2', 'http://app.test/orders?page=2', 200);
    doc.fire('success', { page: page('Orders', '/orders?page=2', { page: 2, total: 10 }) });
    doc.fire('finish', { visit });

    const entry = seen[1];
    assert.equal(seen.length, 2);
    assert.equal(entry.kind, 'visit');
    assert.equal(entry.request, 'req2');
    assert.equal(entry.httpStatus, 200);
    assert.equal(entry.url, '/orders?page=2');
    assert.deepEqual(entry.changes, { page: [1, 2] });
    assert.deepEqual(entry.flags, ['preserveState']);
});

test('a partial reload, a validation error, a cancelled visit and an exception are told apart', () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    let current: unknown = null;
    const collector = collectInertia(doc, (entry) => seen.push(entry), () => current);

    const partial = { url: '/orders', method: 'get', only: ['total'], except: [], async: true };
    doc.fire('start', { visit: partial });
    collector.response('req3', '/orders', 200);
    doc.fire('success', { page: page('Orders', '/orders', { total: 11 }) });
    doc.fire('finish', { visit: partial });

    const post = { url: '/orders', method: 'post', only: [], except: [] };
    doc.fire('start', { visit: post });
    collector.response('req4', '/orders', 200);
    current = page('Orders', '/orders', { errors: { name: 'Required' } });
    doc.fire('error', { errors: { name: 'Required' } });
    doc.fire('finish', { visit: post });

    const cancelled = { url: '/slow', method: 'get', cancelled: true };
    doc.fire('start', { visit: cancelled });
    doc.fire('finish', { visit: cancelled });

    const broken = { url: '/boom', method: 'get' };
    doc.fire('start', { visit: broken });
    doc.fire('exception', { exception: new Error('Network Error') });
    doc.fire('finish', { visit: broken });

    assert.deepEqual(
        seen.map((e) => [e.kind, e.status, e.method, e.request]),
        [
            ['partial', 'ok', 'GET', 'req3'],
            ['visit', 'error', 'POST', 'req4'],
            ['visit', 'cancelled', 'GET', null],
            ['visit', 'exception', 'GET', null]
        ]
    );
    assert.deepEqual(seen[0].only, ['total']);
    assert.deepEqual(seen[0].flags, ['async']);
    assert.deepEqual(seen[1].errors, { name: 'Required' });
    assert.equal(seen[2].url, '/slow');
    assert.equal(seen[3].message, 'Network Error');
});

test('a prefetch waits for its response, and clicking it later reuses that request', async () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    const collector = collectInertia(doc, (entry) => seen.push(entry));

    const visit = { url: '/users', method: 'get', prefetch: true };
    doc.fire('before', { visit });
    doc.fire('start', { visit });
    doc.fire('prefetched', { response: JSON.stringify(page('Users', '/users', { users: [] })), visit });
    doc.fire('finish', { visit: { ...visit, completed: true } });
    doc.fire('finish', { visit });
    collector.response('req5', '/users', 200);
    await new Promise((resolve) => setTimeout(resolve));

    const click = { url: '/users', method: 'get', only: [], except: [] };
    doc.fire('before', { visit: click });
    doc.fire('success', { page: page('Users', '/users', { users: [] }) });

    const next = { url: '/teams', method: 'get', only: [], except: [] };
    doc.fire('before', { visit: next });
    doc.fire('start', { visit: next });
    collector.response('req6', '/teams', 200);
    doc.fire('success', { page: page('Teams', '/teams', {}) });
    doc.fire('finish', { visit: next });

    assert.deepEqual(
        seen.map((e) => [e.kind, e.component, e.request, e.flags]),
        [
            ['prefetch', 'Users', 'req5', []],
            ['visit', 'Users', 'req5', ['prefetched']],
            ['visit', 'Teams', 'req6', []]
        ]
    );
    assert.equal(seen[0].httpStatus, 200);
});

test('props over 100 KB keep their sizes but drop their values, and a broken listener never throws', () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    const collector = collectInertia(doc, (entry) => seen.push(entry));

    collector.load(page('Big', '/big', { rows: 'x'.repeat(120_000) }), null);
    doc.fire('success', { page: null });
    doc.fire('finish', { visit: null });

    assert.equal(seen[0].props, null);
    assert.equal(seen[0].sizes.rows, 120_002);
});

test('keeps only the newest 200 entries', () => {
    const doc = fakeDocument();
    const collector = collectInertia(doc, () => {});
    for (let i = 0; i < 205; i++) collector.load(page('P', `/p/${i}`, {}), null);
    assert.equal(collector.entries.length, 200);
    assert.equal(collector.entries[0].url, '/p/5');
});

test('Inertia 3 events keep the page when history is encrypted', () => {
    const doc = fakeDocument();
    const seen: InertiaEntry[] = [];
    const collector = collectInertia(doc, (entry) => seen.push(entry), () => new ArrayBuffer(8));

    const post = { url: '/profile', method: 'post', only: [], except: [] };
    doc.fire('start', { visit: post });
    collector.response('req5', '/profile', 200);
    doc.fire('error', { errors: { email: 'Taken' }, page: page('Profile', '/profile', { name: 'Ana' }) });
    doc.fire('finish', { visit: post });

    const missing = { url: '/gone', method: 'get' };
    doc.fire('start', { visit: missing });
    doc.fire('httpException', { response: { status: 500 } });
    doc.fire('finish', { visit: missing });

    const offline = { url: '/offline', method: 'get' };
    doc.fire('start', { visit: offline });
    doc.fire('networkError', { error: new Error('Network Error') });
    doc.fire('finish', { visit: offline });

    assert.deepEqual(
        seen.map((e) => [e.status, e.component, e.request, e.httpStatus]),
        [
            ['error', 'Profile', 'req5', 200],
            ['invalid', '', null, 500],
            ['exception', '', null, null]
        ]
    );
    assert.deepEqual(seen[0].errors, { email: 'Taken' });
    assert.equal(seen[2].message, 'Network Error');
});
