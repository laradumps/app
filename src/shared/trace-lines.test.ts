import assert from 'node:assert/strict';
import test from 'node:test';
import { isVendorFile, traceLines } from './trace-lines.ts';
import { relativePath } from './lens-mcp.ts';

test('a trace reads as the calls of the project, vendor left out', () => {
    const frames = [
        { file: '/shop/app/Services/Price.php', line: 16, route: 'App\\Services\\Price:total', snippet: { 16: 'x' } },
        { file: '/shop/vendor/laravel/framework/Route.php', line: 276, route: 'Route:run', snippet: [] },
        { file: '/shop/public/index.php', line: 20, route: '' }
    ];

    assert.deepEqual(
        traceLines(frames, (file) => relativePath(file, ['/shop/'])),
        ['app/Services/Price.php:16 App\\Services\\Price:total', 'public/index.php:20']
    );
    assert.deepEqual(traceLines(undefined), []);
    assert.deepEqual(traceLines([null, {}]), []);
});

test('Windows paths are read the same way', () => {
    assert.equal(isVendorFile('C:\\shop\\vendor\\laravel\\Route.php'), true);
    assert.deepEqual(traceLines([{ file: 'C:\\shop\\app\\Price.php', line: 3 }]), ['C:/shop/app/Price.php:3']);
});
