import { collectInertia, readPage, type InertiaEntry } from './inertia-collector';
import { INERTIA_EVENT } from './tab-link';

declare global {
    interface Window {
        __laradumpsLensInertia?: InertiaEntry[];
    }
}

(function startInertiaPlugin() {
    if (window.__laradumpsLensInertia) return;

    const collector = collectInertia(
        document,
        (entry) => window.dispatchEvent(new CustomEvent(INERTIA_EVENT, { detail: entry })),
        () => history.state?.page
    );
    window.__laradumpsLensInertia = collector.entries;

    const Xhr = window.XMLHttpRequest;
    const send = Xhr?.prototype.send;
    if (send) {
        Xhr.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
            this.addEventListener('loadend', () => {
                try {
                    if (new URL(this.responseURL, location.href).origin !== location.origin) return;
                    if (this.getResponseHeader('X-Inertia'))
                        collector.response(this.getResponseHeader('X-LaraDumps-Request'), this.responseURL, this.status);
                } catch {}
            });
            return send.apply(this, args);
        };
    }

    const element = [...document.querySelectorAll<HTMLElement>('[data-page]')].find(
        (el) => !el.dataset.request && readPage(el.tagName === 'SCRIPT' ? el.textContent : el.dataset.page)
    );
    const initial = readPage(history.state?.page) ?? readPage(element?.tagName === 'SCRIPT' ? element.textContent : element?.dataset.page);
    collector.load(
        initial,
        document.querySelector<HTMLScriptElement>('script[data-page][data-request]')?.dataset.request || null
    );
})();
