import test from 'node:test';
import assert from 'node:assert/strict';
import { toInternal } from '../../shared/contract-map.ts';
import { matchesDumpSearch, matchesLogSearch } from './searchMatchers.ts';

const id = '0991ab6c-d7a0-49d5-9c58-4282b93140cd';
const ld = (node: unknown) => ({ ld: node });
const tree = ld({
    t: 'a',
    n: 2,
    k: [
        ['name', 'Zebra'],
        ['age', 4242]
    ]
});
const internal = (type: string, body: unknown): any => toInternal({ id: 'x', type, body } as any, {} as any)[0];
const finds = (type: string, body: unknown, term: string) => matchesDumpSearch(internal(type, body), term);

const bodies: Record<string, [string, unknown]> = {
    'dump of a string': ['dump', { dump: 'Zebra' }],
    'dump of an array': ['dump', { dump: tree }],
    'dump of an object': ['dump', { dump: ld({ t: 'o', c: 'User', id: 7, k: [['#name', 'Zebra']] }) }],
    json: ['json', { string: '{"name":"Zebra"}' }],
    table: ['table', { name: 'People', columns: ['name'], rows: [['Zebra']] }],
    model: ['model', { className: 'App\\Models\\User', relations: [], attributes: [tree, id] }],
    query: ['query', { sql: 'select * from zebra' }],
    queries: ['queries', { query: { sql: 'select * from zebra', bindings: [] }, uri: '/' }],
    dump_group: ['dump_group', { items: [{ name: 'x', dump: 'Zebra', variable_type: 'string' }] }],
    context: ['context', { context: { name: 'Zebra' } }],
    mail: ['mail', { messageId: '1', html: '<p>Zebra</p>', details: {} }],
    http: ['http', { method: 'GET', url: 'https://zebra.test' }],
    jobs: ['jobs', { display_name: 'App\\Jobs\\Zebra', job: ['x', id] }],
    brain: ['brain', { className: 'Zebra' }]
};

for (const [name, [type, body]] of Object.entries(bodies)) {
    test(`search finds the content of a ${name}`, () => {
        assert.ok(finds(type, body, 'zebra'));
        assert.ok(!finds(type, body, 'giraffe'));
        assert.ok(!finds(type, body, '[object'));
    });
}

test('search finds numbers, booleans, keys and class names', () => {
    assert.ok(finds('dump', { dump: 4242 }, '4242'));
    assert.ok(finds('dump', { dump: ld({ t: 'f', v: '3.14159' }) }, '3.14'));
    assert.ok(finds('dump', { dump: tree }, '4242'));
    assert.ok(finds('dump', { dump: tree }, 'age'));
    assert.ok(finds('dump', { dump: ld({ t: 'o', c: 'App\\User', k: [['#active', true]] }) }, 'app\\user'));
    assert.ok(finds('dump', { dump: ld({ t: 'o', c: 'App\\User', k: [['#active', true]] }) }, 'active'));
});

test('search ignores what is not on screen: ids, tags, types and attachment bytes', () => {
    assert.ok(!finds('model', { attributes: [tree, id] }, '0991ab6c'));
    assert.ok(!finds('mail', { html: '<table class="wide">Hi</table>', attachments: [{ body: 'WmVicmE=' }] }, 'table'));
    assert.ok(!finds('mail', { html: 'Hi', attachments: [{ body: 'WmVicmE=' }] }, 'wmv'));
    assert.ok(!finds('dump', { dump: 'Zebra', variable_type: 'string' }, 'string'));
});

test('search still finds a dump by its label', () => {
    const item = { ...internal('dump', { dump: 1 }), with_label: { label: 'Order total' } };
    assert.ok(matchesDumpSearch(item, 'total'));
});

test('search finds the context of a log, encoded or not', () => {
    const log = (context: unknown) => ({ message: 'boom', level: 'error', context });
    assert.ok(matchesLogSearch(log([tree, id]), 'zebra'));
    assert.ok(matchesLogSearch(log({ user: 'Zebra' }), 'zebra'));
    assert.ok(!matchesLogSearch(log([tree, id]), 'object'));
    assert.ok(!matchesLogSearch(log(null), 'zebra'));
});

test('search finds a dump by who called it, not by vendor files', () => {
    const item = {
        ...internal('dump', { dump: 1 }),
        code_snippet: [
            { file: '/shop/app/Order.php', line: 17 },
            { file: '/shop/vendor/laravel/Route.php', line: 2 }
        ]
    };
    assert.ok(matchesDumpSearch(item, 'order.php'));
    assert.ok(!matchesDumpSearch(item, 'route.php'));
});
