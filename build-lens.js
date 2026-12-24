import { buildSync } from 'esbuild';
import { build as viteBuild } from 'vite';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'zlib';

const root = import.meta.dirname;
const outDir = resolve(root, 'dist-lens');
const targetDir = resolve(root, '../laradumps/resources/lens');

const APP_BUDGET_KB = 370;
const scripts = [
    { entry: 'loader.ts', out: 'loader.js', budgetKb: 6 },
    { entry: 'page.ts', out: 'page.js', budgetKb: 1 },
    { entry: 'livewire-plugin.ts', out: 'livewire.js', budgetKb: 2 },
    { entry: 'inertia-plugin.ts', out: 'inertia.js', budgetKb: 2 }
];

const kb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;

mkdirSync(outDir, { recursive: true });
mkdirSync(targetDir, { recursive: true });

console.log('Building LaraDumps Lens...');
for (const { entry, out } of scripts) {
    buildSync({
        entryPoints: [resolve(root, 'src/lens', entry)],
        outfile: resolve(outDir, out),
        bundle: true,
        format: 'iife',
        minify: true,
        target: 'es2020'
    });
}
await viteBuild({ configFile: resolve(root, 'vite.lens.config.js') });

const appContent = readFileSync(resolve(outDir, 'app.js'));
const appGzip = gzipSync(appContent, { level: 9 });
const appBrotli = brotliCompressSync(appContent, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 }
});

const sizes = [
    ...scripts.map(({ out, budgetKb }) => {
        const content = readFileSync(resolve(outDir, out));
        return { out, raw: content.length, gzip: gzipSync(content).length, budgetKb };
    }),
    { out: 'app.js', raw: appContent.length, gzip: appGzip.length, budgetKb: APP_BUDGET_KB }
];

console.log(`\n--- Lens Bundle Sizes ---`);
for (const { out, raw, gzip, budgetKb } of sizes) {
    console.log(`${out}: ${kb(raw)} raw, ${kb(gzip)} gzip (budget: <= ${budgetKb} KB gzip)`);
}
console.log(`app.js.br: ${kb(appBrotli.length)}`);

const over = sizes.filter(({ gzip, budgetKb }) => gzip > budgetKb * 1024);
for (const { out, gzip, budgetKb } of over) {
    console.error(`ERROR: ${out} exceeds gzip budget of ${budgetKb} KB! Actual: ${kb(gzip)}`);
}
if (over.length) process.exit(1);

for (const { out } of sizes) copyFileSync(resolve(outDir, out), resolve(targetDir, out));
writeFileSync(resolve(targetDir, 'app.js.gz'), appGzip);
writeFileSync(resolve(targetDir, 'app.js.br'), appBrotli);

console.log(`\nSuccessfully shipped assets to laradumps/resources/lens/`);
