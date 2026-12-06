import { LENS_SVG, LENS_SVG_FULL } from './icon';
import { isolateLensHost } from './dom-isolation';
import { LIVEWIRE_EVENT, openChannel, TAB_LOCK, type TabMessage } from './tab-link';
/**
 * LaraDumps Lens - Zero-dependency Vanilla Loader
 * Renders the pill immediately from data attributes without any network request.
 * Loads app.js on first user click.
 */

export interface LensSummary {
    dumps: number;
    queries: number;
    duplicates: number;
    n_plus_one?: number;
    failed?: number;
    dropped: number;
    off: string[];
    /** The laradumps_lens_off cookie is set: the server records nothing until it goes. */
    paused?: boolean;
    async?: { total: number; done: number; failed: number };
}

export interface LensBoot {
    page: string;
    token: string;
    request: string;
    summary: LensSummary;
    /** URL of /_laradumps/lens, so apps served from a subfolder work. */
    base: string;
    /** Version of app.js, which is cached immutable like the loader. */
    app: string;
    scriptUrl?: string;
    nonce?: string;
}

declare global {
    interface Window {
        __laradumpsLens?: {
            open(boot: LensBoot): void;
            close?(): void;
            update(boot: LensBoot): void;
            isMounted?: boolean;
            isOpen?: boolean;
            onRequest?(fn: (id: string) => void): () => void;
        };
    }
}

(function initLensLoader() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    // Read attributes from current script tag
    const script = (document.currentScript as HTMLScriptElement)
        || document.querySelector('script[data-page][data-token]');

    if (!script) {
        return;
    }

    const page = script.dataset.page || '';
    const token = script.dataset.token || '';
    const request = script.dataset.request || '';
    let summary: LensSummary = { dumps: 0, queries: 0, duplicates: 0, n_plus_one: 0, failed: 0, dropped: 0, off: [] };

    try {
        if (script.dataset.summary) {
            summary = JSON.parse(script.dataset.summary);
        }
    } catch {}

    const boot: LensBoot = {
        page,
        token,
        request,
        summary,
        base: script.src ? script.src.substring(0, script.src.lastIndexOf('/')) : '/_laradumps/lens',
        app: script.dataset.app || 'dev',
        scriptUrl: script.src,
        nonce: script.nonce || undefined
    };

    // Idempotent: If already running, just update data
    if (window.__laradumpsLens) {
        window.__laradumpsLens.update(boot);
        return;
    }

    // Check if hidden for this browser tab session (Shift + Close)
    try {
        if (sessionStorage.getItem('laradumps.lens.hidden') === '1') {
            return;
        }
    } catch {}

    // Create or reuse custom element container on documentElement (outside body to survive Livewire/Turbo morph)
    let host = document.querySelector('laradumps-lens') as HTMLElement | null;
    let shadow: ShadowRoot;

    if (!host) {
        const lensHost = document.createElement('laradumps-lens');
        host = lensHost;
        isolateLensHost(lensHost);
        document.documentElement.appendChild(host);
        shadow = host.attachShadow({ mode: 'open' });
    } else {
        shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    }

    // The drawer's lamp button saves a theme; without one, follow the OS.
    const themed = host;
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
        let saved: string | null = null;
        try {
            saved = localStorage.getItem('laradumps.lens.theme');
        } catch {}
        themed.setAttribute(
            'data-theme',
            saved === 'light' ? 'light' : saved === 'dark' || saved === 'terminal' ? 'dark' : scheme.matches ? 'dark' : 'light'
        );
        themed.setAttribute('data-skin', saved === 'terminal' ? 'terminal' : 'clean');
    };
    applyTheme();
    scheme.addEventListener('change', applyTheme);

    // Render Pill DOM into Shadow Root
    const pillContainer = document.createElement('div');
    pillContainer.className = 'lens-host-container';

    const style = document.createElement('style');
    style.textContent = `
        :host {
            all: initial;
            display: block;
            position: fixed;
            bottom: 0;
            /* Left: sites put chat widgets and quick-action buttons bottom-right. */
            left: 0;
            z-index: 2147483646;
            font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-size: 12px;
            line-height: 1.4;
            box-sizing: border-box;
            --bg: #131312; --fg: #eeeeec; --muted: #a3a29b; --line: rgb(238 238 236 / .18); --hover: #1e1e1c;
            --accent: #f5b70a; --warn: #f5b70a; --err: #ff6369; --shadow: rgb(0 0 0 / .35);
            color: var(--fg);
        }
        :host([data-theme=light]) {
            --bg: #fff; --fg: #1d2024; --muted: #60646c; --line: #d9d9e0; --hover: #f6f6f8;
            --accent: #f5b70a; --warn: #8a5a00; --err: #b42318; --shadow: rgb(0 0 0 / .1);
        }
        :host([data-skin=terminal]) {
            --bg: #0c0c0c; --line: #2d2d2d; --hover: #191919; --accent: #4ec962;
        }
        /* Pill only: unlayered, a bare * would beat every Tailwind utility in the drawer. */
        .lens-host-container, .lens-host-container *, .lens-host-container *::before, .lens-host-container *::after {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }
        .lens-pill-btn {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            height: 36px;
            min-width: 38px;
            padding: 0 11px;
            background: var(--bg);
            color: var(--fg);
            font: inherit;
            font-size: 12px;
            font-weight: 500;
            border: solid var(--line);
            border-width: 1px 1px 0 0;
            border-radius: 0;
            box-shadow: 0 -8px 24px -8px var(--shadow);
            cursor: pointer;
            user-select: none;
            outline: none;
            transition: background-color 140ms ease, border-color 140ms ease;
        }
        .lens-pill-btn::after {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 2px;
            background: var(--accent);
        }
        :host([data-moved]) .lens-pill-btn {
            border-bottom-width: 1px;
            box-shadow: 0 8px 24px -6px var(--shadow);
        }
        .lens-pill-btn:hover { background: var(--hover); }
        .lens-pill-btn:focus-visible { outline: 1px solid var(--muted); outline-offset: -1px; }
        .lens-brand { display: flex; width: 28px; height: 28px; flex-shrink: 0; }
        .lens-pill-btn.lens-pill-icon { width: 36px; min-width: 36px; padding: 0; overflow: hidden; }
        .lens-pill-icon .lens-brand { width: 100%; height: 100%; }
        .lens-pill-icon:hover .lens-brand { filter: brightness(1.3); }
        :host([data-theme=light]) .lens-pill-icon .lens-brand { width: 28px; height: 28px; }
        :host([data-theme=light]) .lens-pill-icon:hover .lens-brand { filter: none; }
        .lens-stat-item { display: inline-flex; align-items: center; gap: 3px; }
        .lens-muted { color: var(--muted); }
        .lens-dot { position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 999px; background: var(--warn); box-shadow: 0 0 0 1.5px var(--bg); pointer-events: none; }
        .lens-dot-err { background: var(--err); }
        .lens-pill-btn.lens-breaking {
            pointer-events: none;
            animation: lens-break 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @keyframes lens-break {
            0% { transform: scale(1) rotate(0deg); opacity: 1; filter: blur(0px); }
            35% { transform: scale(1.1) rotate(-5deg); opacity: 0.9; }
            100% { transform: scale(0.4) rotate(14deg) translateY(12px); opacity: 0; filter: blur(4px); }
        }
        .lens-placeholder { position: fixed; left: 0; right: 0; bottom: 0; width: 100%; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-width: 1px 0 0 0; border-radius: 0; overflow: hidden; box-shadow: 0 -16px 40px -20px rgb(0 0 0 / .35); }
        :host([data-theme=light]) .lens-placeholder { background: #fff; box-shadow: 0 -16px 40px -20px rgb(0 0 0 / .1); }
        :host([data-skin=terminal]) .lens-placeholder { background: #0c0c0c; border-top-color: #4ec962; }
        .lens-placeholder-bar { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; }
        .lens-placeholder-bar .lens-brand { width: 28px; height: 28px; }
    `;

    shadow.appendChild(style);
    shadow.appendChild(pillContainer);

    const PILL_POS_KEY = 'laradumps.lens.pill';
    const dragHost = host;
    const applyPillBottom = (bottomPx: number) => {
        const clamped = Math.max(0, Math.round(bottomPx));
        if (clamped <= 6) {
            dragHost.removeAttribute('data-moved');
            Object.assign(dragHost.style, { left: '0px', top: 'auto', bottom: '0px' });
            return 0;
        }
        dragHost.setAttribute('data-moved', '');
        Object.assign(dragHost.style, { left: '0px', top: 'auto', bottom: `${clamped}px` });
        return clamped;
    };
    try {
        const savedBottom = Number(localStorage.getItem(PILL_POS_KEY) ?? '0');
        if (Number.isFinite(savedBottom) && savedBottom > 0) applyPillBottom(savedBottom);
    } catch {}

    let dragged = false;
    let lastBottom = 0;
    pillContainer.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        const rect = dragHost.getBoundingClientRect();
        const startY = e.clientY;
        const startBottom = Math.max(0, window.innerHeight - rect.bottom);
        lastBottom = startBottom;
        const onMove = (move: MouseEvent) => {
            const dy = move.clientY - startY;
            if (!dragged && Math.abs(dy) < 3) return;
            dragged = true;
            move.preventDefault();
            const maxBottom = Math.max(0, window.innerHeight - rect.height);
            const nextBottom = Math.min(Math.max(startBottom - dy, 0), maxBottom);
            lastBottom = applyPillBottom(nextBottom <= 6 ? 0 : nextBottom);
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove, true);
            document.removeEventListener('mouseup', onUp, true);
            if (dragged) {
                try {
                    if (lastBottom > 0) localStorage.setItem(PILL_POS_KEY, String(lastBottom));
                    else localStorage.removeItem(PILL_POS_KEY);
                } catch {}
            }
            setTimeout(() => (dragged = false), 0);
        };
        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('mouseup', onUp, true);
    });
    pillContainer.addEventListener('click', (e) => {
        if (!dragged) return;
        e.stopPropagation();
        e.preventDefault();
    }, true);

    const PAUSE_COOKIE = 'laradumps_lens_off';
    const setPaused = (on: boolean) => {
        document.cookie = on
            ? `${PAUSE_COOKIE}=1; path=/; SameSite=Lax; max-age=31536000`
            : `${PAUSE_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
    };

    // Enter and Space press the span buttons inside the pill button, like a click.
    const onPress = (el: HTMLElement, handler: (e: MouseEvent | KeyboardEvent) => void) => {
        el.addEventListener('click', handler);
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') handler(e);
        });
    };

    const ADDED_KEYS = ['dumps', 'queries', 'duplicates', 'n_plus_one', 'failed', 'dropped'] as const;
    type Added = Record<(typeof ADDED_KEYS)[number], number>;
    const noneAdded = (): Added => ({ dumps: 0, queries: 0, duplicates: 0, n_plus_one: 0, failed: 0, dropped: 0 });
    let added = noneAdded();
    let laterRequests = 0;
    let countedRequests = new Set<string>([boot.request]);
    let currentBoot = boot;
    const channel = openChannel();
    const post = (message: TabMessage) => channel?.postMessage(message);
    const requestListeners = new Set<(id: string) => void>();

    const totalOf = (summary: LensSummary): LensSummary => {
        const total = { ...summary };
        for (const key of ADDED_KEYS) total[key] = (Number(summary[key]) || 0) + added[key];
        return total;
    };

    const countResponse = (id: string | null, header: string | null) => {
        if (!id || countedRequests.has(id)) return;
        post({ type: 'ajax', page: currentBoot.page, id });
        requestListeners.forEach((fn) => fn(id));
        if (!header) return;
        let summary: Partial<Added>;
        try {
            summary = JSON.parse(header);
        } catch {
            return;
        }
        countedRequests.add(id);
        laterRequests++;
        for (const key of ADDED_KEYS) added[key] += Number(summary[key]) || 0;
        renderPill(currentBoot);
    };

    if (!summary.paused) {
        window.addEventListener(LIVEWIRE_EVENT, (e) => post({ type: 'livewire', page: currentBoot.page, entry: (e as CustomEvent).detail }));

        const PAGE_HEADER = 'X-LaraDumps-Page';
        const sameOrigin = (url: string | URL) => {
            try {
                return new URL(url, location.href).origin === location.origin;
            } catch {
                return false;
            }
        };

        const fetchFn = window.fetch;
        window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
            let navigation = false;
            if (sameOrigin(input instanceof Request ? input.url : input)) {
                const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
                navigation = headers.has('X-Livewire-Navigate');
                headers.set(PAGE_HEADER, currentBoot.page);
                init = { ...init, headers };
            }
            const result = fetchFn.call(this, input, init);
            if (navigation) return result;
            result.then((res) => countResponse(res.headers.get('X-LaraDumps-Request'), res.headers.get('X-LaraDumps-Summary'))).catch(() => {});
            return result;
        };

        const urls = new WeakMap<XMLHttpRequest, string | URL>();
        const open = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
            urls.set(this, args[1] as string | URL);
            return (open as (...a: unknown[]) => void).apply(this, args);
        } as typeof XMLHttpRequest.prototype.open;
        const send = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.send = function (...args: Parameters<XMLHttpRequest['send']>) {
            const url = urls.get(this);
            if (url !== undefined && sameOrigin(url)) {
                try {
                    this.setRequestHeader(PAGE_HEADER, currentBoot.page);
                } catch {}
            }
            this.addEventListener('loadend', () => {
                try {
                    countResponse(this.getResponseHeader('X-LaraDumps-Request'), this.getResponseHeader('X-LaraDumps-Summary'));
                } catch {}
            });
            return send.apply(this, args);
        };
    }

    function renderPill(currBoot: LensBoot) {
        const s = totalOf(currBoot.summary);

        if (s.paused) {
            pillContainer.innerHTML = `
                <button type="button" class="lens-pill-btn" title="Lens is paused: this browser records nothing. Click to resume" aria-label="LaraDumps paused. Resume recording">
                    <span class="lens-brand">${LENS_SVG}</span>
                    <span class="lens-muted">paused</span>
                    <span class="lens-stat-item">▶</span>
                </button>
            `;
            (pillContainer.querySelector('.lens-pill-btn') as HTMLElement).addEventListener('click', () => {
                setPaused(false);
                location.reload();
            });
            return;
        }

        const dumpsLabel = `${s.dumps} ${s.dumps === 1 ? 'dump' : 'dumps'}`;
        const later = laterRequests === 0 ? '' : ` plus ${laterRequests} later ${laterRequests === 1 ? 'request' : 'requests'}`;
        const sentence = `LaraDumps, this page${later}: ${dumpsLabel}, ${s.off?.includes('queries') ? 'queries off' : `${s.queries} ${s.queries === 1 ? 'query' : 'queries'}`}`
            + ((s.failed ?? 0) > 0 ? `, ${s.failed} failed` : '')
            + ((s.n_plus_one ?? 0) > 0 ? `, ${s.n_plus_one} N+1` : '')
            + (s.duplicates > 0 ? `, ${s.duplicates} duplicate ${s.duplicates === 1 ? 'query' : 'queries'}` : '')
            + '. Open panel';
        const dot = (s.failed ?? 0) > 0
            ? '<span class="lens-dot lens-dot-err" aria-hidden="true"></span>'
            : (s.n_plus_one ?? 0) > 0
                ? '<span class="lens-dot" aria-hidden="true"></span>'
                : '';
        const issues = [
            (s.failed ?? 0) > 0 ? `${s.failed} failed ${s.failed === 1 ? 'query' : 'queries'}` : '',
            (s.n_plus_one ?? 0) > 0 ? `${s.n_plus_one} N+1 call ${s.n_plus_one === 1 ? 'site' : 'sites'}` : '',
            s.duplicates > 0 ? `${s.duplicates} duplicate ${s.duplicates === 1 ? 'query' : 'queries'}` : '',
            s.dropped > 0 ? `${s.dropped} payloads past the cap, counted but not kept` : ''
        ].filter(Boolean).join(', ');

        pillContainer.innerHTML = `
            <button type="button" class="lens-pill-btn lens-pill-icon" aria-label="${sentence}" title="${sentence}${issues ? ` (${issues})` : ''} · Double-click to hide">
                <span class="lens-brand">${LENS_SVG_FULL}</span>
                ${dot}
            </button>
        `;

        const pillBtn = pillContainer.querySelector('.lens-pill-btn') as HTMLElement;
        let clickTimer: ReturnType<typeof setTimeout> | null = null;

        pillBtn.addEventListener('click', () => {
            if (clickTimer) clearTimeout(clickTimer);
            clickTimer = setTimeout(() => {
                clickTimer = null;
                openLens(currBoot);
            }, 190);
        });

        pillBtn.addEventListener('dblclick', (e: MouseEvent) => {
            e.stopPropagation();
            e.preventDefault();
            if (clickTimer) {
                clearTimeout(clickTimer);
                clickTimer = null;
            }
            pillBtn.classList.add('lens-breaking');
            setTimeout(() => {
                if (e.shiftKey) {
                    try {
                        sessionStorage.setItem('laradumps.lens.hidden', '1');
                    } catch {}
                    host?.remove();
                    return;
                }
                if (window.__laradumpsLens?.isOpen) window.__laradumpsLens.close?.();
                pillContainer.style.display = 'none';
            }, 280);
        });

        if (window.__laradumpsLens?.isOpen) pillBtn.style.display = 'none';
    }

    renderPill(boot);

    let isAppLoading = false;

    function openLens(targetBoot: LensBoot) {
        if (window.__laradumpsLens?.isOpen) {
            window.__laradumpsLens.close?.();
            return;
        }

        // Until app.js takes over, open is this function itself.
        const controller = window.__laradumpsLens;
        if (controller?.open && controller.open !== openLens) {
            controller.open(targetBoot);
            return;
        }

        if (isAppLoading) return;
        isAppLoading = true;

        // Preload page records in parallel with app.js so slow connections avoid a second waterfall.
        try {
            const preloadUrl = `${targetBoot.base}/pages/${targetBoot.page}?token=${encodeURIComponent(targetBoot.token)}&light=1&backend=`;
            (window as Window & { __laradumpsLensPreload?: { page: string; promise: Promise<Response> } }).__laradumpsLensPreload = {
                page: targetBoot.page,
                promise: fetch(preloadUrl, { headers: { Accept: 'application/json' }, cache: 'no-store' })
            };
        } catch {}

        // Lazy load app.js on first user click
        const appScript = document.createElement('script');
        appScript.src = `${targetBoot.base}/app.js?v=${encodeURIComponent(targetBoot.app)}`;
        appScript.setAttribute('fetchpriority', 'high');
        if (targetBoot.nonce) {
            appScript.nonce = targetBoot.nonce;
        }

        appScript.onload = () => {
            isAppLoading = false;
            if (!inTab) window.__laradumpsLens?.open(currentBoot);
        };
        appScript.onerror = () => {
            isAppLoading = false;
            unreserve();
            console.error('LaraDumps Lens: Failed to load app.js');
        };

        document.head.appendChild(appScript);
    }

    // Register initial global controller interface
    window.__laradumpsLens = {
        open: openLens,
        update: (newBoot: LensBoot) => {
            if (newBoot.page !== currentBoot.page) {
                added = noneAdded();
                laterRequests = 0;
                countedRequests = new Set([newBoot.request]);
                document.querySelectorAll<HTMLScriptElement>('script[data-page][data-token]').forEach((tag) => {
                    if (tag.dataset.page !== newBoot.page) tag.remove();
                });
            }
            currentBoot = newBoot;
            renderPill(newBoot);
            post({ type: 'page', boot: newBoot });
        },
        onRequest: (fn: (id: string) => void) => {
            requestListeners.add(fn);
            return () => requestListeners.delete(fn);
        },
        isMounted: true,
        isOpen: false
    };

    // Livewire shows a failed request in <dialog>.showModal(): the top layer, above any z-index, with the
    // rest of the page inert. Reopen it as a plain dialog under the Lens so the drawer stays usable.
    let demoting: HTMLDialogElement | null = null;
    // close() fires `close`, and Livewire then deletes the dialog; swallow that one before it gets there.
    document.addEventListener(
        'close',
        (e) => {
            if (e.target === demoting) {
                e.stopImmediatePropagation();
                demoting = null;
            }
        },
        true
    );
    const whenBody = (fn: (body: HTMLElement) => void) => {
        if (document.body) fn(document.body);
        else document.addEventListener('DOMContentLoaded', () => document.body && fn(document.body), { once: true });
    };

    const livewireObserver = new MutationObserver(() => {
        const dialog = document.getElementById('livewire-error') as HTMLDialogElement | null;
        if (!dialog?.open || !dialog.matches(':modal')) return;
        demoting = dialog;
        dialog.close();
        // Full screen with Livewire's 50px gap as padding: a click there still lands on the dialog, which closes it.
        Object.assign(dialog.style, {
            position: 'fixed',
            inset: '0',
            margin: '0',
            width: '100%',
            height: '100%',
            maxWidth: 'none',
            maxHeight: 'none',
            padding: '50px',
            border: '0',
            boxSizing: 'border-box',
            background: 'rgba(0, 0, 0, .5)',
            zIndex: '2147483645'
        });
        dialog.show();
    });
    whenBody((body) => livewireObserver.observe(body, { childList: true }));
    document.addEventListener('keydown', (e) => {
        const t = e.composedPath()[0] as HTMLElement;
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyL' && !t.isContentEditable && !t.matches?.('input,textarea,select')) {
            e.preventDefault();
            openLens(currentBoot);
        }
    });
    document.addEventListener('keydown', (e) => {
        const dialog = document.getElementById('livewire-error') as HTMLDialogElement | null;
        if (e.key === 'Escape' && dialog?.open && !dialog.matches(':modal')) dialog.close();
    });

    function reserve(saved: { height?: number; pinned?: boolean; collapsed?: boolean }) {
        const bar = 38;
        const height = saved.pinned && saved.collapsed
            ? `${bar}px`
            : `min(${saved.height && saved.height >= bar && saved.height <= window.innerHeight * 0.85 ? saved.height : 340}px, 85vh)`;
        const box = document.createElement('div');
        box.className = 'lens-placeholder';
        box.style.height = height;
        box.innerHTML = `<div class="lens-placeholder-bar"><span class="lens-brand">${LENS_SVG}</span><span>Loading Lens…</span></div>`;
        shadow.appendChild(box);
        if (saved.pinned) whenBody((body) => (body.style.paddingBottom = height));
        const pill = pillContainer.querySelector('.lens-pill-btn') as HTMLElement | null;
        if (pill) pill.style.display = 'none';
    }

    function unreserve() {
        shadow.querySelector('.lens-placeholder')?.remove();
        if (document.body) document.body.style.paddingBottom = '';
        const pill = pillContainer.querySelector('.lens-pill-btn') as HTMLElement | null;
        if (pill) pill.style.display = '';
    }

    const REOPEN_KEY = 'laradumps.lens.reopen';
    let inTab = false;
    const tabOpened = (wasOpen: boolean) => {
        if (inTab || !navigator.locks) return;
        inTab = true;
        if (window.__laradumpsLens?.isOpen) window.__laradumpsLens.close?.();
        if (wasOpen) {
            try {
                sessionStorage.setItem(REOPEN_KEY, '1');
            } catch {}
        }
        unreserve();
        themed.style.display = 'none';
        navigator.locks.request(TAB_LOCK, () => {
            inTab = false;
            themed.style.display = '';
            try {
                if (sessionStorage.getItem(REOPEN_KEY) !== '1') return;
                sessionStorage.removeItem(REOPEN_KEY);
            } catch {
                return;
            }
            openLens(currentBoot);
        });
    };
    channel?.addEventListener('message', ({ data }: MessageEvent<TabMessage>) => {
        if (data?.type === 'tab-open') tabOpened(!!window.__laradumpsLens?.isOpen || isAppLoading);
    });
    post({ type: 'page', boot });

    // Reopen the drawer the user left open on the previous page (§7.5), unless the Lens tab shows it.
    let saved: { open?: boolean; height?: number; pinned?: boolean; collapsed?: boolean } = {};
    try {
        saved = JSON.parse(localStorage.getItem('laradumps.lens') || '{}');
    } catch {}
    const reopen = !summary.paused && saved.open === true;
    const resume = () => {
        if (!reopen) return;
        reserve(saved);
        openLens(boot);
    };
    if (navigator.locks) {
        navigator.locks
            .query()
            .then(({ held }) => (held?.some((lock) => lock.name === TAB_LOCK) ? tabOpened(reopen) : resume()))
            .catch(resume);
    } else {
        resume();
    }
})();
