import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oldestOverCap } from './screenCap.ts';

const on = (screen: string) => ({ to_screen: { screen_name: screen } });

test('evicts only the oldest item of the incoming screen once that screen is full', () => {
    const items = [on('home'), on('queries'), on('home'), on('queries')];
    assert.equal(oldestOverCap(items, 'queries', 2), 1);
    assert.equal(oldestOverCap(items, 'home', 3), -1);
    assert.equal(oldestOverCap(items, 'mail', 1), -1);
});

test('a busy screen never evicts another screen', () => {
    const items = [on('home'), ...Array.from({ length: 5 }, () => on('queries'))];
    assert.equal(oldestOverCap(items, 'queries', 5), 1);
    assert.equal(oldestOverCap(items, 'home', 5), -1);
});
