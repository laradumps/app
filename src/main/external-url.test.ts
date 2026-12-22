import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachmentPath, externalUrlAllowed, navigationDecision } from './external-url.ts';
import { IDE_HANDLERS } from '../shared/ide-handlers.ts';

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

test('will-navigate denies navigation to a scheme it does not know', () => {
    const page = 'file:///Applications/LaraDumps.app/Contents/Resources/app.asar/dist/index.html';
    for (const target of [
        'javascript:alert(1)',
        'vscode://ms-python.python/run?cmd=x',
        'vscode:extension/evil.ext',
        'phpstorm://settings?x=1',
        'ms-msdt:/id PCWDiagnostic',
        'smb://attacker.example/share',
        'chrome://settings',
        'about:blank',
        'data:text/html,<script>alert(1)</script>',
        'blob:file:///abc',
        'file:///etc/passwd',
        'not a url'
    ]) {
        assert.equal(navigationDecision(target, page), 'deny', target);
    }
    assert.equal(navigationDecision(page + '#/settings', page), 'allow');
    assert.equal(navigationDecision('http://localhost:5173/?tab=2', 'http://localhost:5173/'), 'allow');
    assert.equal(navigationDecision('https://laradumps.dev/docs', page), 'external');
    assert.equal(navigationDecision('http://localhost:5173/other', 'http://localhost:5173/'), 'external');
});

test('will-navigate opens a file link of every editor in the settings', () => {
    const page = 'file:///Applications/LaraDumps.app/Contents/Resources/app.asar/dist/index.html';
    for (const handler of Object.keys(IDE_HANDLERS)) {
        const link = handler
            .replace('{wsl_config}', 'wsl+Ubuntu')
            .replace('{filepath}', '/home/ada/acme-shop/routes/web.php')
            .replace('{line}', '12');
        assert.equal(navigationDecision(link, page), 'allow', link);
    }
});
