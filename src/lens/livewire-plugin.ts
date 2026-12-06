import { collectLivewire, type LivewireEntry } from './livewire-collector';
import { LIVEWIRE_EVENT } from './tab-link';

declare global {
    interface Window {
        __laradumpsLensLivewire?: LivewireEntry[];
        __laradumpsLivewire?: { hover(id: string | null): void };
        Livewire?: { hook?: unknown; all?(): { id: string; name: string }[] };
    }
}

const STYLE = `:host{all:initial}
.box{position:fixed;z-index:2147483644;pointer-events:none;background:rgb(111 168 220/.55)}
.tip{position:fixed;z-index:2147483644;pointer-events:none;padding:5px 8px;border-radius:3px;background:#fff;color:#222;box-shadow:0 1px 4px rgb(0 0 0/.35);font:11px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif;white-space:nowrap}
.tip b{color:#881280;font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace}
.tip i{margin-left:8px;color:#888;font-style:normal}
.tip::before{content:'';position:absolute;left:10px;width:8px;height:8px;background:#fff;transform:rotate(45deg)}
.below::before{top:-4px;box-shadow:-1px -1px 1px rgb(0 0 0/.12)}
.above::before{bottom:-4px;box-shadow:1px 1px 1px rgb(0 0 0/.12)}`;

(function startLivewirePlugin() {
    if (typeof window === 'undefined' || window.__laradumpsLensLivewire) return;
    window.__laradumpsLensLivewire = [];

    let layer: ShadowRoot | null = null;
    window.__laradumpsLivewire = {
        hover(id) {
            const el = id ? document.querySelector(`[wire\\:id="${CSS.escape(id)}"]`) : null;
            const r = el?.getBoundingClientRect();
            if (!layer) {
                if (!r) return;
                const host = document.createElement('laradumps-livewire');
                layer = host.attachShadow({ mode: 'open' });
                document.documentElement.append(host);
            }
            if (!id || !r || !r.width || !r.height) return void layer.replaceChildren();
            const below = r.bottom + 34 < innerHeight && !(window.__laradumpsLens?.isOpen && r.top > 34);
            const above = !below && r.top > 34;
            layer.innerHTML = `<style>${STYLE}</style><div class="box"></div><div class="tip ${above ? 'above' : 'below'}"><b></b><i>${Math.round(r.width)} × ${Math.round(r.height)}</i></div>`;
            Object.assign((layer.querySelector('.box') as HTMLElement).style, {
                left: `${r.left}px`,
                top: `${r.top}px`,
                width: `${r.width}px`,
                height: `${r.height}px`
            });
            Object.assign((layer.querySelector('.tip') as HTMLElement).style, {
                left: `${Math.max(4, Math.min(r.left, innerWidth - 280))}px`,
                top: `${below ? r.bottom + 8 : above ? r.top - 32 : Math.max(r.top, 0) + 8}px`
            });
            layer.querySelector('b')!.textContent = window.Livewire?.all?.().find((c) => c.id === id)?.name ?? '';
        }
    };

    let started = false;
    const start = () => {
        if (started || typeof window.Livewire?.hook !== 'function') return;
        started = true;
        window.__laradumpsLensLivewire = collectLivewire(
            window.Livewire,
            (entry) => window.dispatchEvent(new CustomEvent(LIVEWIRE_EVENT, { detail: entry })),
            () => document.querySelector<HTMLScriptElement>('script[data-page][data-request]')?.dataset.request || null
        );
    };
    document.addEventListener('livewire:navigating', () => {
        window.__laradumpsLensLivewire!.length = 0;
    });
    start();
    if (!started) document.addEventListener('livewire:init', start, { once: true });
})();
