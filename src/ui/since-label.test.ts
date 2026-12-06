import assert from 'node:assert/strict';
import test from 'node:test';
import { sinceLabel } from './since-label.ts';

const now = Date.UTC(2026, 11, 6, 12, 0, 0);
const ago = (seconds: number) => now - seconds * 1000;

test('reads as now under 45 seconds', () => {
    assert.equal(sinceLabel(ago(10), now, 'en'), 'now');
});

test('picks minutes, hours and days', () => {
    assert.equal(sinceLabel(ago(50), now, 'en'), '1 minute ago');
    assert.equal(sinceLabel(ago(5 * 60), now, 'en'), '5 minutes ago');
    assert.equal(sinceLabel(ago(3 * 3600), now, 'en'), '3 hours ago');
    assert.equal(sinceLabel(ago(2 * 86400), now, 'en'), '2 days ago');
});

test('follows the app locale', () => {
    assert.equal(sinceLabel(ago(5 * 60), now, 'pt-BR'), 'há 5 minutos');
});

test('never reads a future time as ahead', () => {
    assert.equal(sinceLabel(now + 60_000, now, 'en'), 'now');
});
