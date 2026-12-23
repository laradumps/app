import test from 'node:test';
import assert from 'node:assert/strict';
import { screenIcon } from './screen-icons.ts';

test('a screen icon is always one of the presets, never markup from the record', () => {
    const table = screenIcon('table');

    assert.match(screenIcon('layers'), /^<path /);
    assert.notEqual(screenIcon('layers'), table);

    for (const icon of [
        '<image href=x onerror=alert(1) />',
        ' <script>alert(1)</script>',
        'constructor',
        '__proto__',
        '',
        null,
        undefined,
        {}
    ]) {
        assert.equal(screenIcon(icon), table);
    }
});
