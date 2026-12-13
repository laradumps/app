import assert from 'node:assert/strict';
import test from 'node:test';
import {
    CODE_FONT_OPTIONS,
    UI_FONT_OPTIONS,
    codeFontForUi,
    defaultCodeFontSize,
    resolveCodeFontId,
    resolveCodeFontSize,
    resolveCodeFontStack,
    resolveFontOffsetPx,
    resolveUiFontId,
    resolveUiFontStack
} from './code-font.ts';

test('resolveUiFontId falls back to geist for unknown values', () => {
    assert.equal(resolveUiFontId('inter'), 'inter');
    assert.equal(resolveUiFontId('unknown'), 'geist');
    assert.equal(resolveUiFontId(undefined), 'geist');
});

test('codeFontForUi pairs sans fonts with geist-mono, system with system, and mono with itself', () => {
    assert.equal(codeFontForUi('geist'), 'geist-mono');
    assert.equal(codeFontForUi('inter'), 'geist-mono');
    assert.equal(codeFontForUi('plus-jakarta'), 'geist-mono');
    assert.equal(codeFontForUi('system'), 'system');
    assert.equal(codeFontForUi('fira-code'), 'fira-code');
    assert.equal(codeFontForUi('jetbrains-mono'), 'jetbrains-mono');
});

test('resolveUiFontStack appends platform sans fallback', () => {
    assert.equal(
        resolveUiFontStack('geist', 'darwin'),
        "'Geist Variable', 'Geist', -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    );
    assert.equal(resolveUiFontStack('system', 'win32'), "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif");
    assert.equal(UI_FONT_OPTIONS.length, 8);
});

test('resolveCodeFontId falls back to geist-mono for unknown values', () => {
    assert.equal(resolveCodeFontId('jetbrains-mono'), 'jetbrains-mono');
    assert.equal(resolveCodeFontId('unknown'), 'geist-mono');
    assert.equal(resolveCodeFontId(undefined), 'geist-mono');
});

test('resolveCodeFontStack keeps bundled font first and appends platform system fallback', () => {
    assert.equal(
        resolveCodeFontStack('geist-mono', 'darwin'),
        "'Geist Mono Variable', 'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace"
    );
    assert.equal(
        resolveCodeFontStack('ibm-plex-mono', 'win32'),
        "'IBM Plex Mono', 'Cascadia Mono', Consolas, ui-monospace, monospace"
    );
    assert.equal(resolveCodeFontStack('system', 'darwin'), "ui-monospace, 'SF Mono', Menlo, monospace");
    assert.equal(resolveCodeFontStack('system', 'win32'), "'Cascadia Mono', Consolas, ui-monospace, monospace");
});

test('resolveCodeFontSize and resolveFontOffsetPx validate allowed sizes and compute offset per platform', () => {
    assert.equal(defaultCodeFontSize('darwin'), 12);
    assert.equal(defaultCodeFontSize('win32'), 13);
    assert.equal(resolveCodeFontSize(14, 'darwin'), 14);
    assert.equal(resolveCodeFontSize(99, 'darwin'), 12);
    assert.equal(resolveCodeFontSize(undefined, 'win32'), 13);
    assert.equal(resolveFontOffsetPx(12, 'darwin'), 0);
    assert.equal(resolveFontOffsetPx(14, 'darwin'), 2);
    assert.equal(resolveFontOffsetPx(11, 'darwin'), -1);
    assert.equal(resolveFontOffsetPx(12, 'win32'), -1);
    assert.equal(CODE_FONT_OPTIONS.length, 5);
});
