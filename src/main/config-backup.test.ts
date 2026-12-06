import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findYamlBackups, restoreYamlBackups, withFileMovedAside } from './config-backup.ts';

const fresh = () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'config-backup-')), 'laradumps.yaml');
    fs.writeFileSync(file, 'old');
    return file;
};

test('the file is gone while run works, and the new one stays on success', async () => {
    const file = fresh();
    await withFileMovedAside(file, async () => {
        assert.equal(fs.existsSync(file), false);
        fs.writeFileSync(file, 'new');
    });
    assert.equal(fs.readFileSync(file, 'utf8'), 'new');
    assert.equal(fs.existsSync(`${file}.setup-backup`), false);
});

test('a failed run puts the old file back', async () => {
    const file = fresh();
    await assert.rejects(
        withFileMovedAside(file, async () => {
            fs.writeFileSync(file, 'half');
            throw new Error('php not found');
        }),
        /php not found/
    );
    assert.equal(fs.readFileSync(file, 'utf8'), 'old');
});

test('no file before means nothing to restore', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'config-backup-')), 'laradumps.yaml');
    await assert.rejects(withFileMovedAside(file, async () => Promise.reject(new Error('x'))));
    assert.equal(fs.existsSync(file), false);
});

test('findYamlBackups and restoreYamlBackups restore v4 yaml backups', () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'yaml-bak-a-'));
    const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'yaml-bak-b-'));
    fs.writeFileSync(path.join(dirA, 'laradumps.yaml'), 'version: 3');
    fs.writeFileSync(path.join(dirA, 'laradumps.yaml.bak'), 'app:\n  primary_host: 127.0.0.1\n');
    fs.writeFileSync(path.join(dirB, 'laradumps.yaml'), 'version: 3');

    assert.deepEqual(findYamlBackups([dirA, dirA, dirB]), [path.resolve(dirA)]);
    assert.equal(restoreYamlBackups([dirA, dirB]), 1);
    assert.equal(fs.readFileSync(path.join(dirA, 'laradumps.yaml'), 'utf8'), 'app:\n  primary_host: 127.0.0.1\n');
    assert.equal(fs.existsSync(path.join(dirA, 'laradumps.yaml.bak')), false);
    assert.equal(fs.readFileSync(path.join(dirB, 'laradumps.yaml'), 'utf8'), 'version: 3');
});
