import { buildSync } from 'esbuild';
import { copyFileSync, cpSync } from 'fs';

const dev = process.argv[2] === '--dev';

const options = {
    platform: 'node',
    bundle: true,
    target: 'node20',
    external: ['electron', 'cpu-features'],
    define: {
        'process.env.NODE_ENV': `"${dev ? 'development' : 'production'}"`
    },
    loader: {
        '.node': 'file'
    }
};

buildSync({
    entryPoints: ['src/main/main.ts'],
    outfile: 'dist/main.cjs',
    ...options,
    define: { ...options.define, __LD_PLATFORM__: 'process.platform' },
    minify: process.argv[2] !== '--dev'
});

buildSync({
    entryPoints: ['src/preload/preload.js'],
    outfile: 'dist/preload.cjs',
    ...options
});

buildSync({
    entryPoints: ['src/mcp-server/index.ts'],
    outfile: 'dist/mcp-server.js',
    ...options,
    format: 'esm',
    banner: {
        js: `#!/usr/bin/env node
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
`
    }
});

copyFileSync('build/icon.png', 'dist/icon.png');
copyFileSync('build/icon.icns', 'dist/icon.icns');
cpSync('src/img/app-icons', 'dist/app-icons', { recursive: true });
