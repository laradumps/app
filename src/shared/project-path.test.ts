import test from 'node:test';
import assert from 'node:assert/strict';
import { sameProject } from './project-path.ts';

test('matches a project with and without the trailing slash', () => {
    assert.equal(sameProject('/dev/shop/', '/dev/shop'), true);
    assert.equal(sameProject('C:\\dev\\shop\\', 'C:\\dev\\shop'), true);
});

test('never matches another project or a missing path', () => {
    assert.equal(sameProject('/dev/shop', '/dev/shop-api'), false);
    assert.equal(sameProject('/dev/shop', undefined), false);
    assert.equal(sameProject('', ''), false);
});
