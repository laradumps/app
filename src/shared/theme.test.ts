import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    MAX_CSS_BYTES,
    colorErrors,
    customThemeCss,
    cssErrors,
    parseTheme,
    parseThemeCatalog,
    PRO_THEME_OFFLINE_GRACE_MS,
    parseThemeLayout,
    proThemeVerdict,
    themeCss,
    themeLayout,
    themeIdFromInput,
    themeIdFromLink
} from './theme.ts';

const ID = '01m7b858yrw5djv8fjmhj10ndd';

test('theme links: only the exact install link, id lowercased', () => {
    assert.equal(themeIdFromLink(`laradumps://theme/install?id=${ID}`), ID);
    assert.equal(themeIdFromLink(`laradumps://theme/install?id=${ID.toUpperCase()}`), ID);
    assert.equal(themeIdFromLink(`laradumps://theme/install?id=${ID}&x=1`), null);
    assert.equal(themeIdFromLink(`laradumps://theme/install?id=${ID}\n`), null);
    assert.equal(themeIdFromLink(`laradumps://theme/remove?id=${ID}`), null);
    assert.equal(themeIdFromLink(`https://evil.test/?laradumps://theme/install?id=${ID}`), null);
    assert.equal(
        themeIdFromLink('laradumps://theme/install?id=01M7B858YRW5DJV8FJMHJ10NDU'),
        null,
        'U is not Crockford'
    );
    assert.equal(themeIdFromInput(`  ${ID.toUpperCase()} `), ID);
    assert.equal(themeIdFromInput(`laradumps://theme/install?id=${ID}`), ID);
    assert.equal(themeIdFromInput('not an id'), null);
});

test('theme css: refuses anything that loads, runs or leaves its scope', () => {
    const bad = [
        '@import url(x.css);',
        'body { background: url(https://evil.test/a.png) }',
        'body { background: URL( "//evil.test/a.png" ) }',
        '@font-face { font-family: x; src: url(https://evil.test/x.woff2) }',
        'body { background: image-set("https://evil.test/a.png" 1x) }',
        'body { background: \\75 rl(https://evil.test) }',
        'a { cursor: javascript:alert(1) }',
        'a { width: expression(alert(1)) }',
        '</style><script>alert(1)</script>',
        '} body { color: red }',
        'a { content: "{" } } body { color: red }',
        'a { content: "x }',
        'a { color: red } /* }',
        'a'.repeat(MAX_CSS_BYTES + 1)
    ];
    for (const css of bad) assert.notDeepEqual(cssErrors(css), [], css.slice(0, 60));

    assert.deepEqual(
        cssErrors(
            'color-scheme: dark; .card { border-radius: 1rem; background: url("data:image/svg+xml;utf8,<svg/>") } /* { */ a::before { content: "}" }'
        ),
        []
    );
});

test('theme colors: custom properties with color values only', () => {
    assert.deepEqual(
        colorErrors({
            '--color-primary': '#3fb8c9',
            '--color-base-100': 'oklch(21% 0.03 280)',
            '--x': 'rgb(1 2 3 / 50%)'
        }),
        []
    );
    assert.notDeepEqual(colorErrors({ color: '#fff' }), []);
    assert.notDeepEqual(colorErrors({ '--x': 'red; background: url(x)' }), []);
    assert.notDeepEqual(colorErrors({ '--x': '#fff}body{' }), []);
    assert.notDeepEqual(colorErrors(['#fff']), []);
});

test('parseTheme keeps known fields, checks the id and scopes the css', () => {
    const payload = {
        id: ID,
        name: 'Harbor',
        author: 'LaraDumps',
        version: '1.0.0',
        premium: false,
        colors: { '--color-primary': '#3fb8c9' },
        css: 'color-scheme: dark;',
        extra: 'x'
    };

    const result = parseTheme(payload, ID);
    assert.ok('theme' in result);
    assert.deepEqual(Object.keys(result.theme), ['id', 'name', 'version', 'premium', 'colors', 'css']);
    assert.equal(
        themeCss(result.theme),
        `[data-theme="ld-${ID}"] {\n    --color-primary: #3fb8c9;\ncolor-scheme: dark;\n}`
    );

    assert.ok('errors' in parseTheme({ ...payload, id: '01m7b8590342c5n25k9smarrp5' }, ID));
    assert.ok('errors' in parseTheme({ ...payload, css: '@import "x";' }, ID));
    assert.ok('errors' in parseTheme({ ...payload, premium: 'no' }, ID));
    assert.ok('errors' in parseTheme(null, ID));
});

test('theme layouts keep only closed variants and provide rollout presets', () => {
    assert.deepEqual(
        parseThemeLayout({ tabs: 'taskbar', dump: 'window', chrome: 'classic', cli: true, script: '<x>' }),
        {
            tabs: 'taskbar',
            dump: 'window',
            chrome: 'classic',
            cli: true
        }
    );
    assert.equal(parseThemeLayout({ tabs: '<script>' }), undefined);
    assert.deepEqual(parseThemeLayout({ sidebar: 'buddies' }), { sidebar: 'buddies' });
    assert.equal(parseThemeLayout({ sidebar: 'chat' }), undefined);
    assert.deepEqual(themeLayout({ name: 'Taskbar 2001' }), {
        menubar: true,
        dump: 'window',
        chrome: 'classic'
    });
    assert.deepEqual(themeLayout({ name: 'Terminal' }), {
        cli: true
    });
    assert.deepEqual(themeLayout({ name: 'Taskbar 2001', layout: { tabs: 'side' } }), { tabs: 'side' });
});

test('pro themes: need a Pro account, offline keeps them for the grace window only', () => {
    const now = 1_000_000_000_000;
    const online = { signedIn: true, checked: true };
    const offline = { signedIn: true, checked: false, isPro: false };

    assert.equal(proThemeVerdict({ ...online, isPro: true }, null, now), 'verified');
    assert.equal(proThemeVerdict({ ...online, isPro: false }, now, now), 'remove');
    assert.equal(proThemeVerdict({ signedIn: false, checked: true, isPro: false }, now, now), 'remove');
    // Never confirmed Pro on this computer: Pro themes left by another account go before /v1/me answers.
    assert.equal(proThemeVerdict(offline, null, now), 'remove');
    assert.equal(proThemeVerdict(offline, now - PRO_THEME_OFFLINE_GRACE_MS, now), 'grace');
    assert.equal(proThemeVerdict(offline, now - PRO_THEME_OFFLINE_GRACE_MS - 1, now), 'remove');
});

test('custom theme: free keeps only its variables, pro keeps the css, unsafe css is dropped for both', () => {
    const pasted = `[data-theme="custom"] { color-scheme: "dark"; --color-primary: oklch(72% 0.17 300); --radius-box: 0.5rem; --x: red }
/* --color-base-100: #fff; */
.card { border: 3px outset #fff; --depth: 1 }`;

    assert.equal(
        customThemeCss(pasted, false),
        '[data-theme="custom"] {\n    color-scheme: dark;\n    --color-primary: oklch(72% 0.17 300);\n    --radius-box: 0.5rem;\n    --depth: 1;\n}'
    );
    assert.equal(customThemeCss(pasted, true), pasted);
    assert.equal(customThemeCss('.card { border: 0 }', false), '');
    assert.equal(customThemeCss('@import url(https://evil.test/x.css); --color-primary: #fff;', true), '');
    assert.equal(
        customThemeCss('--color-primary: #fff;', false),
        '[data-theme="custom"] {\n    --color-primary: #fff;\n}'
    );
});

test('parseThemeCatalog keeps valid rows and drops bad ones', () => {
    const good = {
        id: '01m7kj5azd0mks1tth86f734x5',
        name: 'Ember',
        description: 'Warm',
        author: 'LaraDumps',
        premium: false,
        downloads: 12,
        colors: { '--color-base-100': '#1a1a1a', '--color-primary': 'oklch(70% 0.2 40)' },
        css: 'ignored'
    };
    const rows = parseThemeCatalog({
        data: [good, { ...good, id: '../etc' }, { ...good, colors: { '--color-primary': 'url(x)' } }, null]
    });

    assert.equal(rows.length, 1);
    assert.deepEqual(Object.keys(rows[0]).sort(), [
        'author',
        'colors',
        'description',
        'downloads',
        'id',
        'name',
        'premium'
    ]);
    assert.deepEqual(parseThemeCatalog({ nope: 1 }), []);
});
