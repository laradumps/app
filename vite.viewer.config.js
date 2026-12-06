import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'path';
import tailwindcss from '@tailwindcss/vite';

// Browser viewer for share links. Reuses the renderer's components and styles.
// The API, storage and live socket hosts go into the CSP `connect-src` of index.html (%VITE_...%), so a build must name them.
export default defineConfig(({ command }) => {
    const dev = command === 'serve';
    const local = {
        VITE_CLOUD_API_URL: 'http://localhost:8080',
        VITE_CLOUD_STORAGE_URL: 'http://localhost:9010',
        VITE_CLOUD_SOCKET_URL: 'ws://localhost:8081'
    };
    for (const [key, value] of Object.entries(local)) {
        if (dev) process.env[key] ??= value;
        if (!process.env[key]) throw new Error(`${key} is not set`);
    }
    // Vite's dev client talks to the dev server over a websocket.
    process.env.VITE_CSP_DEV ??= dev ? 'ws://localhost:5174' : '';

    return {
        root: 'src/viewer/',
        base: '/',
        define: {
            __LD_PLATFORM__: JSON.stringify('web')
        },
        plugins: [vue(), tailwindcss()],
        server: {
            port: 5174,
            strictPort: true
        },
        resolve: {
            alias: {
                '@ui': resolve(import.meta.dirname, 'src/ui'),
                '@shared': resolve(import.meta.dirname, 'src/shared'),
                '@': resolve(import.meta.dirname, 'src/renderer')
            }
        },
        build: {
            outDir: '../../dist-viewer/',
            emptyOutDir: true
        }
    };
});
