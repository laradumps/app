import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'path';
import { lensSources, pickLangKeys } from './lang-keys.js';

const messages = {
    copy: 'Copy',
    settings: { title: 'Settings', shortcut: { clear: 'Clear', top: 'Top' } },
    tabs: { queries: 'Queries', logs: 'Logs' },
    unused: { deep: 'Never named' }
};

test('keeps only the leaves a source names and the subtrees under a template prefix', () => {
    const picked = pickLangKeys(messages, [
        "t('copy')",
        '$t(`tabs.${name}`)',
        "const x = 'settings.shortcut.clear'",
        "store('settings')"
    ]);

    assert.deepEqual(picked, {
        copy: 'Copy',
        settings: { shortcut: { clear: 'Clear' } },
        tabs: { queries: 'Queries', logs: 'Logs' }
    });
});

test('returns an empty object when nothing is named', () => {
    assert.deepEqual(pickLangKeys(messages, ['const a = 1']), {});
});

test('walks the Lens entry through its imports and leaves the lang files out', () => {
    const src = resolve(import.meta.dirname, '..');
    const files = lensSources(resolve(src, 'lens/main.ts'), src).map((file) => file.replaceAll('\\', '/'));

    assert.ok(files.some((file) => file.endsWith('lens/LensApp.vue')));
    assert.ok(!files.some((file) => file.includes('/ui/lang/')));
});
