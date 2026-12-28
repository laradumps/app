import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const src = resolve(import.meta.dirname, '../..');
const bundle = await build({
    entryPoints: [resolve(import.meta.dirname, 'projectActivity.ts')],
    alias: { '@shared': `${src}/shared` },
    bundle: true,
    write: false,
    format: 'esm'
});
const { recordEntry, markOpened, totalOf, lastEntryAt, idleObservers, forgetActivity, savedActivity, restoreActivity } =
    await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

const MINUTE = 60_000;
const A = '/w/a';
const everyMinute = (screen: string, from: number, to: number) => {
    for (let minute = from; minute <= to; minute++) recordEntry(A, screen, minute * MINUTE);
};

afterEach(() => forgetActivity(A));

test('an observer that keeps sending while its tab stays closed for 30 minutes is idle', () => {
    everyMinute('queries', 0, 29);
    assert.deepEqual(idleObservers(A, ['queries'], 29 * MINUTE), []);
    everyMinute('queries', 30, 30);
    assert.deepEqual(idleObservers(`${A}/`, ['queries'], 30 * MINUTE), [{ screen: 'queries', waiting: 31, since: 0 }]);
});

test('opening the tab starts the count again and keeps the total', () => {
    everyMinute('queries', 0, 40);
    markOpened(A, ['queries'], 40 * MINUTE);
    everyMinute('queries', 41, 60);
    assert.deepEqual(idleObservers(A, ['queries'], 60 * MINUTE), []);
    assert.equal(totalOf(A, 'queries'), 61);
    everyMinute('queries', 61, 70);
    assert.equal(idleObservers(A, ['queries'], 70 * MINUTE)[0].waiting, 30);
});

test('nothing is said about an observer that is off, stopped sending or is on by default', () => {
    everyMinute('queries', 0, 40);
    everyMinute('logs', 0, 40);
    assert.deepEqual(idleObservers(A, ['logs'], 40 * MINUTE), []);
    assert.deepEqual(idleObservers(A, ['queries'], 90 * MINUTE), []);
});

test('the last entry of a project comes from any of its screens', () => {
    assert.equal(lastEntryAt(A), null);
    recordEntry(A, 'home', 5);
    recordEntry(A, 'logs', 9);
    assert.equal(lastEntryAt(A), 9);
});

test('a reload keeps the counts and the time the tab was last opened', () => {
    everyMinute('queries', 0, 40);
    const saved = JSON.parse(JSON.stringify(savedActivity()));
    forgetActivity(A);
    assert.equal(lastEntryAt(A), null);
    restoreActivity(saved);
    assert.deepEqual(idleObservers(A, ['queries'], 40 * MINUTE), [{ screen: 'queries', waiting: 41, since: 0 }]);
    recordEntry(A, 'queries', 41 * MINUTE);
    assert.equal(totalOf(A, 'queries'), 42);
});
