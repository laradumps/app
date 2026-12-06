import assert from 'node:assert/strict';
import test from 'node:test';
import { appIcon } from './app-icon.ts';

test('appIcon keeps a known icon and falls back to classic', () => {
    assert.equal(appIcon('console'), 'console');
    assert.equal(appIcon('carbon'), 'carbon');
    assert.equal(appIcon(undefined), 'classic');
    assert.equal(appIcon('../../etc/passwd'), 'classic');
});
