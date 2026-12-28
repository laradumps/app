import assert from 'node:assert/strict';
import test from 'node:test';
import {
    defaultActiveFrameIndex,
    frameMethodLabel,
    frameSnippetEntries,
    groupTraceFrames,
    hasExpandableSnippet,
    relativeFramePath,
    snippetHtml,
    splitFramePath,
    traceCaller
} from './codeSnippet.ts';

test('splits relative paths cleanly against project root or common laravel directories', () => {
    assert.equal(
        relativeFramePath('/Users/dev/acme-shop/app/Http/Controllers/UserController.php', '/Users/dev/acme-shop'),
        'app/Http/Controllers/UserController.php'
    );
    assert.deepEqual(splitFramePath('/var/www/html/routes/web.php'), {
        dir: 'routes/',
        base: 'web.php'
    });
});

test('extracts multi-line snippets in numeric order and ignores single-line parser call fallbacks', () => {
    const real = {
        file: '/app/app/Services/Pay.php',
        line: 42,
        route: 'App\\Services\\Pay:charge',
        snippet: { '43': 'return true;', '41': 'try {', '42': '$a->run();' }
    };
    assert.equal(hasExpandableSnippet(real), true);
    assert.deepEqual(
        frameSnippetEntries(real).map((line) => line.lineNumber),
        ['41', '42', '43']
    );
    assert.equal(frameMethodLabel(real), 'App\\Services\\Pay:charge');

    const fallback = {
        file: '/vendor/pkg/File.php',
        line: 10,
        route: '#/vendor/pkg/File.php:10',
        snippet: { '10': 'Pkg\\File->boot()' }
    };
    assert.equal(hasExpandableSnippet(fallback), false);
    assert.equal(frameMethodLabel(fallback), 'Pkg\\File->boot()');
});

test('collapses consecutive vendor frames and opens first expandable app frame by default', () => {
    const frames = [
        { file: '/app/vendor/laravel/Exception.php', line: 5, route: 'A', snippet: { '5': 'x', '6': 'y' } },
        { file: '/app/vendor/laravel/Router.php', line: 12, route: 'B', snippet: { '12': 'x', '13': 'y' } },
        { file: '/app/vendor/symfony/Kernel.php', line: 20, route: 'C', snippet: { '20': 'x', '21': 'y' } },
        { file: '/app/app/Http/Controller.php', line: 30, route: 'Ctrl:index', snippet: { '29': 'a', '30': 'b' } }
    ];

    assert.equal(defaultActiveFrameIndex(frames), 3);

    const collapsed = groupTraceFrames(frames, new Set());
    assert.deepEqual(
        collapsed.map((row) => (row.kind === 'vendor-group' ? `group:${row.group}:${row.count}` : row.index)),
        [0, 'group:1:2', 3]
    );

    const expanded = groupTraceFrames(frames, new Set([1]));
    assert.deepEqual(
        expanded.map((row) => (row.kind === 'vendor-group' ? `group:${row.group}:${row.open}` : row.index)),
        [0, 'group:1:true', 1, 2, 3]
    );
});

test('a hostile code line stays text when the highlighter fails', () => {
    const line = `<img src=x onerror="alert('x')">`;
    const fail = () => {
        throw new Error('language not registered');
    };
    assert.equal(snippetHtml(line, fail), '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;');
    assert.equal(
        snippetHtml('$a', (text) => `<b>${text}</b>`),
        '<b>$a</b>'
    );
    assert.equal(snippetHtml('', fail), '&nbsp;');
});

test('the caller of a trace is the nearest call of the project', () => {
    const frame = (file: string, line = 1) => ({ file, line, snippet: [] });
    const [line, vendor, action, index] = [
        '/shop/app/Price.php',
        '/shop/vendor/a.php',
        '/shop/app/Order.php',
        '/shop/public/index.php'
    ].map((file) => frame(file));

    assert.equal(traceCaller([line, action, vendor, index]), action);
    assert.equal(traceCaller([line, vendor, action, vendor, index]), action);
    assert.equal(traceCaller([line, index]), index);
    assert.equal(traceCaller([line, vendor, vendor, index]), null);
    assert.equal(traceCaller([line]), null);
    assert.equal(traceCaller([]), null);
});

test('Windows paths lose the project folder and fold vendor too', () => {
    assert.deepEqual(splitFramePath('C:\\shop\\app\\Actions\\Order.php', 'C:\\shop'), {
        dir: 'app/Actions/',
        base: 'Order.php'
    });
    assert.equal(
        groupTraceFrames(
            [1, 2, 3].map((line) => ({ file: 'C:\\shop\\vendor\\a.php', line, snippet: [] })),
            new Set()
        ).length,
        2
    );
});
