export const PAGE_HEADER = 'X-LaraDumps-Page';
export const LEFT_KEY = 'laradumps.lens.left';
export const PREVIOUS_KEY = 'laradumps.lens.previous';
export const GONE_COOKIE = 'laradumps_lens_gone';

export function markGone(cookie: string, previous: string | null, current: string): string {
    const raw =
        cookie
            .split('; ')
            .find((c) => c.startsWith(`${GONE_COOKIE}=`))
            ?.slice(GONE_COOKIE.length + 1) ?? '';
    const ids = raw.split(',').filter((id) => /^[a-f0-9]{32}$/.test(id) && id !== current && id !== previous);
    if (previous && /^[a-f0-9]{32}$/.test(previous)) ids.push(previous);
    return `${GONE_COOKIE}=${ids.slice(-10).join(',')}; path=/; SameSite=Lax; max-age=600`;
}

export interface LensNet {
    page: string;
    left: string | null;
    pending: [string | null, string | null][];
    onResponse: ((id: string | null, summary: string | null) => void) | null;
}

declare global {
    interface Window {
        __laradumpsLensNet?: LensNet;
    }
}

export function sameOrigin(url: string | URL, base: string = location.href): boolean {
    try {
        return new URL(url, base).origin === new URL(base).origin;
    } catch {
        return false;
    }
}

export function installPageTagging(win: Window & typeof globalThis, page: string): LensNet {
    if (win.__laradumpsLensNet) {
        win.__laradumpsLensNet.page = page;
        return win.__laradumpsLensNet;
    }

    const net: LensNet = { page, left: null, pending: [], onResponse: null };
    win.__laradumpsLensNet = net;

    try {
        net.left = win.sessionStorage.getItem(LEFT_KEY);
        const previous = win.sessionStorage.getItem(PREVIOUS_KEY);
        win.sessionStorage.removeItem(LEFT_KEY);
        win.sessionStorage.removeItem(PREVIOUS_KEY);
        if (win.document) win.document.cookie = markGone(win.document.cookie, previous, page);
    } catch {}
    win.addEventListener?.('pagehide', () => {
        try {
            win.sessionStorage.setItem(LEFT_KEY, win.location.pathname + win.location.search);
            win.sessionStorage.setItem(PREVIOUS_KEY, net.page);
        } catch {}
    });

    const report = (id: string | null, summary: string | null) => {
        if (!id) return;
        if (net.onResponse) net.onResponse(id, summary);
        else if (net.pending.length < 200) net.pending.push([id, summary]);
    };

    const fetchFn = win.fetch;
    if (typeof fetchFn === 'function') {
        win.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
            let navigation = false;
            if (sameOrigin(input instanceof Request ? input.url : input, win.location.href)) {
                const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
                navigation = headers.has('X-Livewire-Navigate');
                headers.set(PAGE_HEADER, net.page);
                init = { ...init, headers };
            }
            const result = fetchFn.call(this, input, init);
            if (!navigation) {
                result
                    .then((res) =>
                        report(res.headers.get('X-LaraDumps-Request'), res.headers.get('X-LaraDumps-Summary'))
                    )
                    .catch(() => {});
            }
            return result;
        } as typeof win.fetch;
    }

    const Xhr = win.XMLHttpRequest;
    if (typeof Xhr === 'function') {
        const urls = new WeakMap<XMLHttpRequest, string | URL>();
        const open = Xhr.prototype.open;
        Xhr.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
            urls.set(this, args[1] as string | URL);
            return (open as (...a: unknown[]) => void).apply(this, args);
        } as typeof Xhr.prototype.open;
        const send = Xhr.prototype.send;
        Xhr.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
            const url = urls.get(this);
            if (url !== undefined && sameOrigin(url, win.location.href)) {
                try {
                    this.setRequestHeader(PAGE_HEADER, net.page);
                } catch {}
                this.addEventListener('loadend', () => {
                    try {
                        report(
                            this.getResponseHeader('X-LaraDumps-Request'),
                            this.getResponseHeader('X-LaraDumps-Summary')
                        );
                    } catch {}
                });
            }
            return send.apply(this, args);
        };
    }

    return net;
}

(function initLensPage() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const script = document.currentScript as HTMLScriptElement | null;
    const page = script?.dataset.lensPage;
    if (page) installPageTagging(window, page);
})();
