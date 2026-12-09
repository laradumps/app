import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findProjectFavicon, projectFallbackKind } from './project-icon-resolve.ts';

test('project fallback kind prioritizes laravel, then composer, then default', () => {
    const withFiles = (files: string[]) => (target: string) => files.includes(path.basename(target));

    assert.equal(projectFallbackKind('/tmp/app', withFiles(['artisan', 'composer.json'])), 'laravel');
    assert.equal(projectFallbackKind('/tmp/pkg', withFiles(['composer.json'])), 'composer');
    assert.equal(projectFallbackKind('/tmp/other', withFiles(['package.json'])), 'default');
});

test('findProjectFavicon returns non-empty public favicon and ignores empty or missing ones', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-proj-icon-'));
    try {
        assert.equal(findProjectFavicon(dir), null);

        const pub = path.join(dir, 'public');
        fs.mkdirSync(pub);
        fs.writeFileSync(path.join(pub, 'favicon.png'), '');
        assert.equal(findProjectFavicon(dir), null);

        fs.writeFileSync(path.join(pub, 'favicon.ico'), 'ico-bytes');
        const found = findProjectFavicon(dir);
        assert.ok(found?.file.endsWith('favicon.ico'));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
