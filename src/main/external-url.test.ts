import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachmentPath, externalUrlAllowed } from './external-url.ts';

test('openExternal never gets a file: url or an app scheme', () => {
    for (const url of [
        'file:///Applications/Calculator.app',
        'file:///etc/passwd',
        'file://attacker.example/share/payload.exe',
        'FILE:///tmp/x',
        'smb://attacker.example/share',
        'javascript:alert(1)',
        'vscode://file/etc/passwd',
        'not a url'
    ]) {
        assert.equal(externalUrlAllowed(url), false, url);
    }
    for (const url of ['https://laradumps.dev/docs', 'http://localhost:8000', 'mailto:hi@example.com']) {
        assert.equal(externalUrlAllowed(url), true, url);
    }
});

test('an attachment is revealed only as an existing local file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ld-attach-'));
    const file = join(dir, 'invoice.pdf');
    writeFileSync(file, 'x');
    mkdirSync(join(dir, 'folder'));

    assert.equal(attachmentPath(file)?.endsWith('invoice.pdf'), true);
    assert.equal(attachmentPath(join(dir, 'folder')), null);
    assert.equal(attachmentPath(join(dir, 'missing.pdf')), null);
    assert.equal(attachmentPath('relative/invoice.pdf'), null);
    assert.equal(attachmentPath('//attacker.example/share/payload.exe'), null);
    assert.equal(attachmentPath('\\\\attacker.example\\share\\payload.exe'), null);
    assert.equal(attachmentPath(file + '\0.txt'), null);
    assert.equal(attachmentPath(42), null);
});
