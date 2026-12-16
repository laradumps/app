import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LANG_DIR = import.meta.dirname;

function flattenKeys(node, prefix = '') {
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        const nextKey = prefix ? `${prefix}.${key}` : key;
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            Object.assign(out, flattenKeys(value, nextKey));
        } else {
            out[nextKey] = value;
        }
    }
    return out;
}

async function loadLocale(fileName) {
    const mod = await import(pathToFileURL(path.join(LANG_DIR, fileName)).href);
    return flattenKeys(mod.default);
}

test('pt-BR has every translation key defined in en.js', async () => {
    const en = await loadLocale('en.js');
    const ptBr = await loadLocale('pt-BR.js');
    const missing = Object.keys(en).filter((key) => !(key in ptBr));

    assert.deepEqual(missing, []);
});

test('no locale defines keys missing from en.js and reports missing keys for secondary locales', async (t) => {
    const en = await loadLocale('en.js');
    const enKeys = new Set(Object.keys(en));
    const files = fs
        .readdirSync(LANG_DIR)
        .filter((name) => name.endsWith('.js') && name !== 'en.js' && !name.endsWith('.test.js'))
        .sort();

    for (const file of files) {
        const locale = await loadLocale(file);
        const localeKeys = new Set(Object.keys(locale));
        const extra = [...localeKeys].filter((key) => !enKeys.has(key));
        assert.deepEqual(extra, [], `${file} has keys not present in en.js`);

        if (file !== 'pt-BR.js') {
            const missing = [...enKeys].filter((key) => !localeKeys.has(key));
            if (missing.length > 0) {
                t.diagnostic(`${file}: missing ${missing.length} keys -> ${missing.join(', ')}`);
            }
        }
    }
});
