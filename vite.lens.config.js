import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'path';
import tailwindcss from '@tailwindcss/vite';

const SFC_CSS = '__LD_LENS_SFC_CSS__';

/**
 * Library mode writes the components' <style> blocks to a separate .css file, which never reaches the shadow root.
 * Move that CSS into app.js, where main.ts adopts it with the rest.
 */
const inlineSfcCss = () => ({
    name: 'laradumps-lens-inline-sfc-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter((name) => name.endsWith('.css'));
        const css = assets.map((name) => String(bundle[name].source)).join('\n');
        assets.forEach((name) => delete bundle[name]);

        const chunk = Object.values(bundle).find((item) => item.type === 'chunk');
        if (!chunk || !chunk.code.includes(SFC_CSS)) {
            this.error(`${SFC_CSS} placeholder not found in app.js`);
        }
        // The minifier may fold the placeholder into a '…', "…" or `…` literal: escape for all three.
        const escaped = css.replace(/[\\`$"'\n\r\u2028\u2029]/g, (c) =>
            ({ '\n': '\\n', '\r': '\\r', '\u2028': '\\u2028', '\u2029': '\\u2029' })[c] ?? `\\${c}`
        );
        chunk.code = chunk.code.replace(SFC_CSS, () => escaped);
    }
});

const dropUnused = () => ({
    name: 'laradumps-lens-drop-unused',
    enforce: 'pre',
    load(id) {
        if (id.endsWith('/img/icon.png')) return 'export default ""';
        return null;
    }
});

export default defineConfig({
    define: {
        __LD_PLATFORM__: JSON.stringify('web'),
        'process.env.NODE_ENV': JSON.stringify('production'),
        // See src/lens/storage.ts: stores must not write to the host page's localStorage.
        localStorage: 'globalThis.__laradumpsLensStorage',
        'window.localStorage': 'globalThis.__laradumpsLensStorage'
    },
    plugins: [dropUnused(), vue(), tailwindcss(), inlineSfcCss()],
    resolve: {
        alias: [
            { find: '@ui', replacement: resolve(import.meta.dirname, 'src/ui') },
            { find: '@shared', replacement: resolve(import.meta.dirname, 'src/shared') }
        ]
    },
    build: {
        outDir: resolve(import.meta.dirname, 'dist-lens'),
        emptyOutDir: false,
        sourcemap: false,
        lib: {
            entry: resolve(import.meta.dirname, 'src/lens/main.ts'),
            name: 'LaraDumpsLensApp',
            formats: ['iife'],
            fileName: () => 'app.js'
        }
    }
});
