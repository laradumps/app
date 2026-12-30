import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { JsonStore } from './json-store.ts';

let file = '';
beforeEach(() => {
    file = join(fs.mkdtempSync(join(tmpdir(), 'ld-store-')), 'nested', 'config.json');
});

const seed = (content: string) => {
    fs.mkdirSync(join(file, '..'), { recursive: true });
    fs.writeFileSync(file, content);
};

test('reads a file written by electron-store and keeps the keys it does not know', () => {
    seed(
        '{\n\t"environments": {\n\t\t"shop": "/code/shop"\n\t},\n\t"proj_order": {\n\t\t"all": ["shop"]\n\t},\n\t"other": 1\n}'
    );
    const store = new JsonStore(file);

    assert.deepEqual(store.get('environments', {}), { shop: '/code/shop' });
    assert.deepEqual(store.get('proj_order.all', []), ['shop']);

    store.set('proj_order.all', ['blog', 'shop']);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
        environments: { shop: '/code/shop' },
        proj_order: { all: ['blog', 'shop'] },
        other: 1
    });
});

test('returns the fallback without a file, and creates the folder on the first write', () => {
    const store = new JsonStore(file);
    assert.deepEqual(store.get('environments', {}), {});
    assert.equal(store.get('tokens'), undefined);

    store.set('env_order.my.site', ['logs']);
    assert.deepEqual(new JsonStore(file).get('env_order.my.site'), ['logs']);
    assert.deepEqual(fs.readdirSync(join(file, '..')), ['config.json']);
});

test('deletes a key', () => {
    const store = new JsonStore(file);
    store.set('tokens', 'a');
    store.set('device', 'b');
    store.delete('tokens');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { device: 'b' });
});

test('never overwrites a file it cannot parse', () => {
    seed('{"environments": {"shop"');
    const store = new JsonStore(file);
    assert.throws(() => store.get('environments', {}), SyntaxError);
    assert.throws(() => store.set('environments', {}), SyntaxError);
    assert.equal(fs.readFileSync(file, 'utf8'), '{"environments": {"shop"');
});

test('a project named like an object internal does not reach Object.prototype', () => {
    const store = new JsonStore(file);
    store.set('env_order.__proto__.polluted', ['x']);
    assert.equal(({} as any).polluted, undefined);
    assert.equal(store.get('env_order.constructor', null), null);
});

test('writes in place when the file cannot be replaced', (t) => {
    const store = new JsonStore(file);
    store.set('device', 'a');
    t.mock.method(fs, 'renameSync', () => {
        throw Object.assign(new Error('locked'), { code: 'EPERM' });
    });
    store.set('device', 'b');
    assert.equal(store.get('device'), 'b');
    assert.deepEqual(fs.readdirSync(join(file, '..')), ['config.json']);
});
