import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    findLensRecord,
    issuesOf,
    lensDigest,
    lensRows,
    matchesRoute,
    parseLensLines,
    queryShapes,
    redact,
    relativePath,
    suggestRelation
} from './lens-mcp.ts';

const query = (sql: string, pattern: string, ms: number, line = 12, extra: Record<string, unknown> = {}) => ({
    id: Math.random().toString(16).slice(2),
    type: 'queries',
    src: { file: '/var/www/html/app/Http/Controllers/PostController.php', line },
    body: { connectionName: 'mysql', query: { sql, pattern, time: ms }, ...extra }
});

const ordersPage = {
    id: 'req-orders',
    kind: 'page',
    method: 'GET',
    path: '/orders?page=2&token=abc123',
    route: 'orders.index',
    route_uri: 'orders',
    action: 'App\\Http\\Controllers\\OrderController@index',
    status: 200,
    duration_ms: 1450.4,
    memory: 23 * 1048576,
    started_at: 1766030000.5,
    summary: { queries: 4, n_plus_one: 1, duplicates: 0, failed: 0, query_ms: 130, overflow: { queries: 0 } },
    timeline: [{ label: 'controller', start: 12, ms: 900 }],
    auth: { id: 7, label: 'luan@example.com', guard: 'web' },
    payloads: [
        query('select * from `orders` limit 15', 'select * from `orders` limit ?', 20, 20),
        query('select * from `customers` where `customers`.`id` = 1 limit 1', 'select * from `customers` where `customers`.`id` = ? limit ?', 30),
        query('select * from `customers` where `customers`.`id` = 2 limit 1', 'select * from `customers` where `customers`.`id` = ? limit ?', 40),
        query('select * from `customers` where `customers`.`id` = 3 limit 1', 'select * from `customers` where `customers`.`id` = ? limit ?', 40),
        {
            id: 'd1',
            type: 'dump',
            src: { file: '/var/www/html/app/Http/Controllers/OrderController.php', line: 30 },
            body: { t: 'a', k: [['user', 'luan'], ['password', 'hunter2'], ['api_token', 'xyz']] }
        },
        {
            id: 'l1',
            type: 'log_application',
            body: { level: 'error', message: 'Payment failed for order 9', exception: { class: 'RuntimeException', file: '/var/www/html/app/Payments/Gateway.php', line: 88 } }
        }
    ]
};

const apiError = {
    id: 'req-api',
    kind: 'api',
    method: 'POST',
    path: '/api/orders',
    route: 'api.orders.store',
    route_uri: 'api/orders',
    status: 500,
    duration_ms: 80,
    started_at: 1766030100,
    summary: { queries: 1, failed: 1 },
    payloads: [query('insert into `orders` values (1)', 'insert into `orders` values (?)', 2, 40, { failed: true, error: 'SQLSTATE[23000]: Duplicate entry' })]
};

const quiet = { id: 'req-home', kind: 'page', method: 'GET', path: '/', route: 'home', status: 200, duration_ms: 40, started_at: 1766029000, summary: { queries: 2 }, payloads: [] };

const records = [...parseLensLines([JSON.stringify(ordersPage), JSON.stringify(quiet)].join('\n') + '\n{"id":"torn', 'a'.repeat(32)), { page: 'backend', ...apiError }];

test('lens mcp: reads store lines and skips a torn last line', () => {
    assert.equal(records.length, 3);
    assert.equal(records[0].page, 'a'.repeat(32));
});

test('lens mcp: lists newest first, with the issues of lens:requests --issues', () => {
    const { rows } = lensRows(records);
    assert.deepEqual(
        rows.map((row) => row.id),
        ['req-api', 'req-orders', 'req-home']
    );
    assert.deepEqual(rows[0].issues, ['failed query', 'status 500']);
    assert.deepEqual(issuesOf(ordersPage), ['n+1', 'slow']);
    assert.equal(rows[1].path, '/orders?page=2&token=[redacted]');
    assert.deepEqual(
        lensRows(records, { issues: true }).rows.map((row) => row.id),
        ['req-api', 'req-orders']
    );
    assert.deepEqual(
        lensRows(records, { kind: 'api' }).rows.map((row) => row.id),
        ['req-api']
    );
});

test('lens mcp: total counts what the filters match, before the limit', () => {
    const count = (options = {}) => {
        const { total, rows } = lensRows(records, options);
        return [total, rows.length];
    };
    assert.deepEqual(count(), [3, 3]);
    assert.deepEqual(count({ limit: 1 }), [3, 1]);
    assert.deepEqual(count({ issues: true, limit: 1 }), [2, 1]);
    assert.deepEqual(count({ kind: 'job' }), [0, 0]);
});

test('lens mcp: route filter takes a method and path, a glob, a route name or part of a path', () => {
    assert.ok(matchesRoute(ordersPage, 'GET /orders'));
    assert.ok(!matchesRoute(ordersPage, 'POST /orders'));
    assert.ok(matchesRoute(apiError, '/api/*'));
    assert.ok(!matchesRoute(ordersPage, '/api/*'));
    assert.ok(matchesRoute(ordersPage, 'orders.index'));
    assert.ok(matchesRoute(apiError, 'orders'));
});

test('lens mcp: finds a request by id or the latest one', () => {
    assert.equal(findLensRecord(records, 'latest')?.id, 'req-api');
    assert.equal(findLensRecord(records, 'req-home')?.id, 'req-home');
    assert.equal(findLensRecord(records, 'nope'), null);
});

test('lens mcp: groups queries by shape and call site, and flags the N+1', () => {
    const shapes = queryShapes(ordersPage);
    const customers = shapes.find((shape) => shape.sql.includes('customers'));
    assert.equal(customers?.count, 3);
    assert.equal(customers?.distinct.size, 3);
    assert.equal(customers?.site, 'app/Http/Controllers/PostController.php:12');
    assert.equal(suggestRelation('select * from `comments` where `comments`.`post_id` in (1, 2)'), "->with('comments')");
    assert.equal(suggestRelation('select * from `order_items` where `order_items`.`order_id` = ?'), "->with('orderItems')");
    assert.equal(suggestRelation('select 1'), null);
});

test('lens mcp: the digest names the problems and redacts secrets', () => {
    const text = lensDigest(ordersPage, { bases: ['/var/www/html'] });
    assert.match(text, /^# Lens · GET \/orders\?page=2&token=\[redacted\]/);
    assert.match(text, /Issues: n\+1, slow/);
    assert.match(text, /### ×3 · 110 ms · N\+1\napp\/Http\/Controllers\/PostController\.php:12\nHint: eager load with ->with\('customer'\)\./);
    assert.match(text, /RuntimeException: Payment failed for order 9 \(app\/Payments\/Gateway\.php:88\)/);
    assert.match(text, /Full context: php artisan lens:context req-orders/);
    assert.ok(!text.includes('hunter2'));
    assert.ok(!text.includes('xyz'));
    assert.ok(!text.includes('abc123'));

    const failed = lensDigest(apiError);
    assert.match(failed, /## Failed queries\n- SQLSTATE\[23000\]: Duplicate entry/);
});

test('lens mcp: the digest is capped and keeps the pointer to the full context', () => {
    const big = { ...ordersPage, payloads: Array.from({ length: 400 }, (_, i) => query(`select ${i} from t${i}`, `select ? from t${i}`, 1, i)) };
    const text = lensDigest(big, { maxChars: 2000 });
    assert.ok(text.length <= 2000);
    assert.match(text, /Full context: php artisan lens:context req-orders$/);
});

test('lens mcp: redaction follows laradumps-core Redact by key name', () => {
    assert.deepEqual(redact({ user: 'a', Password_Confirmation: 'x', nested: { 'X-Api-Key': 'y' } }), {
        user: 'a',
        Password_Confirmation: '[redacted]',
        nested: { 'X-Api-Key': '[redacted]' }
    });
    assert.deepEqual(redact({ t: 'o', k: [['+secret', 'x'], ['#name', 'b']] }), { t: 'o', k: [['+secret', '[redacted]'], ['#name', 'b']] });
    assert.equal(redact('{"token":"abc","id":1}'), '{"token":"[redacted]","id":1}');
    assert.equal(redact("'password' => 'x'"), "'password' => '[redacted]'");
    assert.equal(redact('DB_PASSWORD: hunter2'), 'DB_PASSWORD: [redacted]');
});

test('lens mcp: relative paths start at the app folders', () => {
    assert.equal(relativePath('/var/www/html/app/Models/User.php'), 'app/Models/User.php');
    assert.equal(relativePath('C:\\code\\shop\\routes\\web.php', ['C:\\code\\shop']), 'routes/web.php');
});

test('lensDigest summarizes the Lens profile instead of dumping it', () => {
    const record = {
        id: 'req-profiled',
        kind: 'page',
        method: 'GET',
        path: '/checkout',
        status: 200,
        duration_ms: 22,
        payloads: [
            {
                type: 'profiler',
                body: {
                    total_duration_ms: 21.8,
                    overhead_ms: 0.78,
                    summary: { by_type: { sql: { total_duration_ms: 9, count: 3 }, controller: { total_duration_ms: 12, count: 1 } } },
                    entries: [
                        { type: 'controller', name: 'CheckoutController@show', duration_ms: 12, self_duration_ms: 3 },
                        { type: 'sql', name: 'select * from orders', duration_ms: 7, origin: { file: '/var/www/html/app/Models/Order.php', line: 40 } }
                    ]
                }
            }
        ]
    };

    const digest = lensDigest(record, { bases: ['/var/www/html'] });

    assert.match(digest, /## Profile\nTotal 21\.8 ms · Lens excluded 0\.78 ms/);
    assert.match(digest, /By type: controller 12 ms \(1\), sql 9 ms \(3\)/);
    assert.match(digest, /- sql select \* from orders: self 7 ms \(app\/Models\/Order\.php:40\)\n- controller CheckoutController@show: self 3 ms/);
    assert.doesNotMatch(digest, /## Dumps/);
});

test('redact leaves an already redacted digest unchanged', () => {
    const digest = lensDigest(ordersPage, { bases: ['/var/www/html'] });
    assert.equal(redact(digest), digest);
});

test('lensDigest says who called a traced dump, vendor left out', () => {
    const snippet = [
        { file: '/var/www/html/app/Services/Price.php', line: 16, route: 'App\\Services\\Price:total' },
        { file: '/var/www/html/vendor/laravel/Route.php', line: 276, route: 'Route:run' },
        { file: '/var/www/html/app/Actions/Order.php', line: 17, route: 'App\\Actions\\Order:handle' }
    ];
    const src = { file: 'app/Services/Price.php', line: 16 };
    const record = {
        id: 'req-traced',
        payloads: [
            { type: 'dump', src, body: { dump: 5000 }, snippet },
            { type: 'trace', src, body: [], snippet }
        ]
    };
    const digest = lensDigest(record, { bases: ['/var/www/html'] });
    const caller = 'called from app/Actions/Order.php:17 App\\Actions\\Order:handle\n';

    assert.ok(`${digest}\n`.includes(`- trace (app/Services/Price.php:16): ${caller}`));
    assert.ok(`${digest}\n`.includes(`"dump":5000} ${caller}`));
    assert.doesNotMatch(digest, /vendor/);
});
