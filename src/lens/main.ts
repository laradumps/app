import './storage';
import '@ui/ipc/install';
import { createApp, ref, type App } from 'vue';
import { createPinia } from 'pinia';
import hljs from 'highlight.js/lib/core';
import php from 'highlight.js/lib/languages/php';
import hljsVuePlugin from '@highlightjs/vue-plugin';
import { vSafeHtml } from '@ui/utils/sanitizeHtml';
import clipboard from '@ui/plugins/clipboard';
import { i18n } from './i18n';
import stylesCss from './lens.css?inline';
import jsonPrettyCss from 'vue-json-pretty/lib/styles.css?inline';
import LensApp, { notifyAjax, notifyInertia, notifyLivewire } from './LensApp.vue';
import type { LivewireEntry } from './livewire-collector';
import type { InertiaEntry } from './inertia-collector';
import { useSettingsStore } from '@ui/stores/settings';
import type { LensBoot } from './loader';
import { readThemeMode, resolveColorScheme, resolvePalette } from './settings';
import { INERTIA_EVENT, LIVEWIRE_EVENT, openChannel, TAB_LOCK, type TabMessage } from './tab-link';
import { startTabAlert } from './tab-alert';
import { isolateLensHost } from './dom-isolation';

hljs.registerLanguage('php', php);

// The components' <style> blocks; vite.lens.config.js swaps this placeholder for their CSS at build time.
const sfcCss: string = '__LD_LENS_SFC_CSS__';
const allCss = stylesCss + '\n' + jsonPrettyCss + '\n' + sfcCss;

// The loader's controller, which re-renders the pill; this file takes over window.__laradumpsLens.
const loader = window.__laradumpsLens;
loader?.onRequest?.(notifyAjax);
window.addEventListener(LIVEWIRE_EVENT, (e) => notifyLivewire((e as CustomEvent<LivewireEntry>).detail));
window.addEventListener(INERTIA_EVENT, (e) => notifyInertia((e as CustomEvent<InertiaEntry>).detail));

let vueAppInstance: App | null = null;
let vm: { refresh(): void } | null = null;
let appContainer: HTMLElement | null = null;
let currentPage: string | null = null;
let mode: 'drawer' | 'tab' = 'drawer';

function adoptStyles(shadow: ShadowRoot) {
    if (typeof CSSStyleSheet === 'undefined' || !('adoptedStyleSheets' in shadow)) {
        const styleEl = document.createElement('style');
        styleEl.textContent = allCss;
        shadow.appendChild(styleEl);
        return;
    }

    try {
        const combinedCss = allCss
            .replaceAll(':root', ':host')
            .replaceAll('[data-theme=dark]', ':host, [data-theme=dark]')
            // The host page's <html> is out of reach from inside the shadow root: key these off the drawer instead.
            .replace(/html\[data-theme=['"]?light['"]?\]/g, '[data-theme=light]')
            .replace(/html:not\(\[data-theme=['"]?light['"]?\]\)/g, '[data-theme=dark]');

        const sheet = new CSSStyleSheet();
        sheet.replaceSync(combinedCss);

        shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];

        // Collect Tailwind 4 @property rules and adopt once on document
        const propertyRules = combinedCss.match(/@property[^}]+}/g) || [];
        if (propertyRules.length > 0 && typeof document !== 'undefined' && 'adoptedStyleSheets' in document) {
            try {
                const docSheet = new CSSStyleSheet();
                docSheet.replaceSync(propertyRules.join('\n'));
                document.adoptedStyleSheets = [...document.adoptedStyleSheets, docSheet];
            } catch {}
        }
    } catch {
        const styleEl = document.createElement('style');
        styleEl.textContent = allCss;
        shadow.appendChild(styleEl);
    }
}

function openDrawer(boot: LensBoot) {
    const host = document.querySelector('laradumps-lens');
    if (!host || !host.shadowRoot) {
        return;
    }

    const shadow = host.shadowRoot;

    // Hide pill while drawer is open
    const pill = shadow.querySelector('.lens-pill-btn') as HTMLElement | null;
    if (pill) {
        pill.style.display = 'none';
    }

    if (!appContainer) {
        appContainer = document.createElement('div');
        appContainer.id = 'lens-app-mount';
        // The loader keeps the theme on the host (toggle or OS); the drawer's daisyUI themes need it inside the shadow root.
        const container = appContainer;
        const syncTheme = () => container.setAttribute('data-theme', host.getAttribute('data-theme') ?? 'dark');
        syncTheme();
        new MutationObserver(syncTheme).observe(host, { attributes: true, attributeFilter: ['data-theme'] });
        shadow.appendChild(appContainer);

        adoptStyles(shadow);
    } else {
        appContainer.style.display = 'block';
    }

    // Same page: keep the app and its data, fetch only what is new (§7.3).
    if (vueAppInstance && currentPage === boot.page) {
        markOpen(true);
        vm?.refresh();
        return;
    }

    if (vueAppInstance) {
        vueAppInstance.unmount();
        vueAppInstance = null;
    }
    currentPage = boot.page;

    const app = createApp(LensApp, {
        boot,
        host: mode,
        onClose: () => {
            closeDrawer();
        },
        onExpand: () => expandToTab(boot)
    });

    const pinia = createPinia();
    app.use(pinia);

    // The settings store writes data-theme on the host page's <html> when created: put the host's value back.
    const hostTheme = document.documentElement.getAttribute('data-theme');
    const settings = useSettingsStore(pinia).settings;
    if (hostTheme === null) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', hostTheme);
    // Payloads carry no date_time, and the request list already groups them.
    settings.grouped_by_time = false;
    app.use(i18n);
    app.use(hljsVuePlugin);
    app.use(clipboard);
    app.directive('safe-html', vSafeHtml);
    app.provide('lensDrawerOpen', drawerOpen);

    vm = app.mount(appContainer) as unknown as { refresh(): void };
    vueAppInstance = app;
    shadow.querySelector('.lens-placeholder')?.remove();

    markOpen(true);
}

const drawerOpen = ref(false);

function markOpen(open: boolean) {
    drawerOpen.value = mode === 'tab' ? true : open;
    if (mode === 'tab') return;
    if (window.__laradumpsLens) {
        window.__laradumpsLens.isOpen = open;
    }

    try {
        const stored = localStorage.getItem('laradumps.lens');
        const parsed = stored ? JSON.parse(stored) : {};
        localStorage.setItem('laradumps.lens', JSON.stringify({ ...parsed, open }));
    } catch {}
    document.cookie = open
        ? 'laradumps_lens_open=1; path=/; SameSite=Lax; max-age=31536000'
        : 'laradumps_lens_open=; path=/; SameSite=Lax; max-age=0';
}

function closeDrawer() {
    const host = document.querySelector('laradumps-lens');
    if (!host || !host.shadowRoot) return;

    const shadow = host.shadowRoot;

    if (appContainer) {
        appContainer.style.display = 'none';
    }
    // Undo the pinned drawer's push; the app puts it back on reopen.
    if (document.body) document.body.style.paddingBottom = '';

    loader?.rerender?.();
    const pill = shadow.querySelector('.lens-pill-btn') as HTMLElement | null;
    if (pill) {
        pill.style.display = 'inline-flex';
        pill.focus();
    }

    markOpen(false);
}

const tabHash = (boot: LensBoot) =>
    `#${new URLSearchParams({ page: boot.page, token: boot.token, request: boot.request })}`;

function expandToTab(boot: LensBoot) {
    window.open(`${boot.base}/tab${tabHash(boot)}`, 'laradumps-lens-tab');
}

function startTab(host: HTMLElement) {
    mode = 'tab';
    drawerOpen.value = true;
    isolateLensHost(host);
    startTabAlert();
    host.attachShadow({ mode: 'open' });
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
        const palette = resolvePalette(readThemeMode(), dark.matches);
        host.setAttribute('data-theme', resolveColorScheme(palette));
        host.setAttribute('data-palette', palette);
    };
    applyTheme();
    dark.addEventListener('change', applyTheme);

    const params = new URLSearchParams(location.hash.slice(1));
    const waiting = document.createElement('div');
    waiting.setAttribute(
        'style',
        'display:grid;place-items:center;height:100vh;font:14px Inter,system-ui,sans-serif;color:#a1a1aa;background:#09090b;text-align:center;padding:24px'
    );
    waiting.textContent = 'Waiting for a page. Open any page of this app in this browser and Lens follows it here.';
    const page = params.get('page') || host.dataset.page;
    const token = params.get('page') ? params.get('token') : host.dataset.token;
    if (!page) host.shadowRoot!.appendChild(waiting);
    else
        openDrawer({
            page,
            token: token ?? '',
            request: params.get('request') ?? '',
            summary: { dumps: 0, queries: 0, duplicates: 0, dropped: 0, off: [] },
            base: location.pathname.replace(/\/tab$/, ''),
            app: ''
        });

    const channel = openChannel();
    channel?.addEventListener('message', ({ data }: MessageEvent<TabMessage>) => {
        if (data?.type === 'page') {
            const boot = data.boot as LensBoot;
            if (!boot?.page || boot.page === currentPage) return;
            history.replaceState(null, '', tabHash(boot));
            waiting.remove();
            openDrawer(boot);
        } else if (data?.type === 'ajax' && data.page === currentPage) {
            notifyAjax(data.id);
        } else if (data?.type === 'livewire' && data.page === currentPage) {
            notifyLivewire(data.entry as LivewireEntry);
        } else if (data?.type === 'inertia' && data.page === currentPage) {
            notifyInertia(data.entry as InertiaEntry);
        }
    });
    navigator.locks?.request(TAB_LOCK, () => {
        channel?.postMessage({ type: 'tab-open' } satisfies TabMessage);
        return new Promise<void>(() => {});
    });
}

function updateLens(boot: LensBoot) {
    loader?.update(boot);
    if (window.__laradumpsLens?.isOpen) {
        openDrawer(boot);
    }
}

// Attach controller methods to existing window.__laradumpsLens
if (typeof window !== 'undefined') {
    window.__laradumpsLens = {
        ...(window.__laradumpsLens || {}),
        open: openDrawer,
        close: closeDrawer,
        update: updateLens,
        isMounted: true,
        isOpen: false
    };
}

const tabHost = document.querySelector<HTMLElement>('laradumps-lens[data-lens-tab]');
if (tabHost) startTab(tabHost);
