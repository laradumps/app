import { buildSync } from 'esbuild';
import { build as viteBuild } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'zlib';

const outDir = resolve(import.meta.dirname, 'dist-lens');
const targetDir = resolve(import.meta.dirname, '../laradumps/resources/lens');

if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true });
}
if (!existsSync(targetDir)) {
    mkdirSync(targetDir, { recursive: true });
}

console.log('Building LaraDumps Lens...');

// 1. Bundle loader.ts
console.log('Bundling loader.ts with esbuild...');
buildSync({
    entryPoints: [resolve(import.meta.dirname, 'src/lens/loader.ts')],
    outfile: resolve(outDir, 'loader.js'),
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020'
});

buildSync({
    entryPoints: [resolve(import.meta.dirname, 'src/lens/page.ts')],
    outfile: resolve(outDir, 'page.js'),
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020'
});

buildSync({
    entryPoints: [resolve(import.meta.dirname, 'src/lens/livewire-plugin.ts')],
    outfile: resolve(outDir, 'livewire.js'),
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020'
});

buildSync({
    entryPoints: [resolve(import.meta.dirname, 'src/lens/inertia-plugin.ts')],
    outfile: resolve(outDir, 'inertia.js'),
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020'
});

// 2. Build app.js with Vite
console.log('Building app.js with Vite...');
await viteBuild({
    configFile: resolve(import.meta.dirname, 'vite.lens.config.js')
});

// 3. Measure sizes and check budgets
const loaderFile = resolve(outDir, 'loader.js');
const appFile = resolve(outDir, 'app.js');
const livewireFile = resolve(outDir, 'livewire.js');
const livewireGzip = gzipSync(readFileSync(livewireFile)).length;
const inertiaFile = resolve(outDir, 'inertia.js');
const inertiaGzip = gzipSync(readFileSync(inertiaFile)).length;
const pageFile = resolve(outDir, 'page.js');
const pageGzip = gzipSync(readFileSync(pageFile)).length;

const loaderContent = readFileSync(loaderFile);
const appContent = readFileSync(appFile);

const loaderGzip = gzipSync(loaderContent).length;
const appGzipped = gzipSync(appContent, { level: 9 });
const appGzip = appGzipped.length;
const appBrotli = brotliCompressSync(appContent, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 }
});
const appBr = appBrotli.length;

console.log(`\n--- Lens Bundle Sizes ---`);
console.log(`loader.js: ${(loaderContent.length / 1024).toFixed(2)} KB raw, ${(loaderGzip / 1024).toFixed(2)} KB gzip (budget: <= 6 KB)`);
console.log(`livewire.js: ${(livewireGzip / 1024).toFixed(2)} KB gzip (budget: <= 2 KB)`);
console.log(`inertia.js: ${(inertiaGzip / 1024).toFixed(2)} KB gzip (budget: <= 2 KB)`);
console.log(`page.js: ${(pageGzip / 1024).toFixed(2)} KB gzip (budget: <= 1 KB)`);
console.log(`app.js:    ${(appContent.length / 1024).toFixed(2)} KB raw, ${(appGzip / 1024).toFixed(2)} KB gzip, ${(appBr / 1024).toFixed(2)} KB br (budget: <= 370 KB gzip)`);

if (loaderGzip > 6 * 1024) {
    console.error(`ERROR: loader.js exceeds gzip budget of 6 KB! Actual: ${(loaderGzip / 1024).toFixed(2)} KB`);
    process.exit(1);
}

if (livewireGzip > 2 * 1024) {
    console.error(`ERROR: livewire.js exceeds gzip budget of 2 KB! Actual: ${(livewireGzip / 1024).toFixed(2)} KB`);
    process.exit(1);
}

if (inertiaGzip > 2 * 1024) {
    console.error(`ERROR: inertia.js exceeds gzip budget of 2 KB! Actual: ${(inertiaGzip / 1024).toFixed(2)} KB`);
    process.exit(1);
}

if (pageGzip > 1024) {
    console.error(`ERROR: page.js exceeds gzip budget of 1 KB! Actual: ${(pageGzip / 1024).toFixed(2)} KB`);
    process.exit(1);
}

if (appGzip > 370 * 1024) {
    console.error(`ERROR: app.js exceeds gzip budget of 370 KB! Actual: ${(appGzip / 1024).toFixed(2)} KB`);
    process.exit(1);
}

// 4. Copy to laradumps package
copyFileSync(loaderFile, resolve(targetDir, 'loader.js'));
copyFileSync(appFile, resolve(targetDir, 'app.js'));
copyFileSync(livewireFile, resolve(targetDir, 'livewire.js'));
copyFileSync(inertiaFile, resolve(targetDir, 'inertia.js'));
copyFileSync(pageFile, resolve(targetDir, 'page.js'));
writeFileSync(resolve(targetDir, 'app.js.gz'), appGzipped);
writeFileSync(resolve(targetDir, 'app.js.br'), appBrotli);

console.log(`\nSuccessfully shipped assets to laradumps/resources/lens/`);
