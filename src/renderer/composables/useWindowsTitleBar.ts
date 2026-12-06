import { onMounted, onUnmounted } from 'vue';
import { appPlatform } from '../../shared/platform';

/** Any CSS color (DaisyUI themes use oklch) as the `rgba()` Electron parses. */
const toRgba = (color: string, ctx: CanvasRenderingContext2D): string => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;

    return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 100) / 100})`;
};

/**
 * Windows draws the real caption buttons over the app's bar (`titleBarOverlay`): keep them the bar's height and the
 * theme's colors when the theme, glass, custom CSS or the bar itself changes.
 */
export function useWindowsTitleBar(): void {
    if (appPlatform !== 'win32') return;

    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    let frame = 0;
    let last = '';

    const sync = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            const bar = document.querySelector<HTMLElement>('[data-ld-part="titlebar"]');
            if (!bar || !ctx) return;

            const payload = {
                color: 'rgba(0, 0, 0, 0)',
                symbolColor: toRgba(getComputedStyle(bar).color, ctx),
                height: bar.clientHeight
            };
            const key = JSON.stringify(payload);
            if (key === last) return;
            last = key;
            window.ipcRenderer.send('main:set-title-bar-overlay', payload);
        });
    };

    const mutations = new MutationObserver(sync);
    const sizes = new ResizeObserver(sync);

    onMounted(() => {
        mutations.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'data-theme', 'style']
        });
        mutations.observe(document.head, { childList: true, subtree: true, characterData: true });
        document.getElementById('themeStylesheet')?.addEventListener('load', sync);
        const bar = document.querySelector('[data-ld-part="titlebar"]');
        if (bar) sizes.observe(bar);
        sync();
    });

    onUnmounted(() => {
        mutations.disconnect();
        sizes.disconnect();
        cancelAnimationFrame(frame);
        document.getElementById('themeStylesheet')?.removeEventListener('load', sync);
    });
}
