import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readSourceFile } from './source-file.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-file-'));
const php = path.join(dir, 'Controller.php');
const secret = path.join(dir, 'id_rsa');
const link = path.join(dir, 'link.php');
fs.writeFileSync(php, '<?php echo 1;');
fs.writeFileSync(secret, 'PRIVATE');

test('reads a PHP source file', async () => {
    assert.equal(await readSourceFile(php), '<?php echo 1;');
});

test('refuses files that are not PHP sources', async () => {
    await assert.rejects(readSourceFile(secret), /Only PHP source files/);
});

// Windows needs extra rights to create file symlinks.
test('refuses a .php symlink that points at another file', { skip: process.platform === 'win32' }, async () => {
    fs.symlinkSync(secret, link);
    await assert.rejects(readSourceFile(link), /Only PHP source files/);
});

test('refuses a directory named like a PHP file and bad input', async () => {
    fs.mkdirSync(path.join(dir, 'dir.php'));
    await assert.rejects(readSourceFile(path.join(dir, 'dir.php')), /Not a file/);
    await assert.rejects(readSourceFile(undefined), /Invalid file path/);
    await assert.rejects(readSourceFile(''), /Invalid file path/);
});
