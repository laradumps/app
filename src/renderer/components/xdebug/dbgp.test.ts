import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markVariables, type XDebugProperty } from './dbgp.ts';

const property = (name: string, value: string | null = '1', type = 'int'): XDebugProperty =>
    ({ name, fullname: name, type, classname: null, numchildren: 0, value }) as XDebugProperty;

const line = '<span class="hljs-variable">$user</span> = <span class="hljs-variable">$total</span>;';

test('known PHP variables are wrapped, with the value escaped in the tooltip', () => {
    const html = markVariables(line, [property('$user', '<b>ana</b>', 'string'), property('$total')]);

    assert.match(html, /data-variable="\$user"/);
    assert.match(html, /data-variable="\$total"/);
    assert.ok(!html.includes('<b>ana</b>'));
});

test('a variable name sent by the debugger peer cannot inject markup', () => {
    const hostile = [
        '$x"><img src=x onerror=alert(1)>',
        '<img src=x onerror=alert(1)>',
        'hljs-variable',
        'class',
        '$user" onmouseover="alert(1)',
        '$a<svg/onload=alert(1)>'
    ];
    const html = markVariables(line, hostile.map((name) => property(name)));

    assert.equal(html, line);
    assert.ok(!/onerror|onload|onmouseover|<img|<svg/.test(html));
});

test('text inside a tag is never rewritten', () => {
    const tagged = '<span title="$user">$user</span>';
    const html = markVariables(tagged, [property('$user')]);

    assert.ok(html.startsWith('<span title="$user">'));
    assert.equal((html.match(/data-variable=/g) ?? []).length, 1);
});
