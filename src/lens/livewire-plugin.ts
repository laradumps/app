import { collectLivewire, type LivewireEntry } from './livewire-collector';
import { LIVEWIRE_EVENT } from './tab-link';

declare global {
    interface Window {
        __laradumpsLensLivewire?: LivewireEntry[];
        Livewire?: { hook?: unknown; all?(): { id: string; name: string }[] };
    }
}

(function startLivewirePlugin() {
    if (window.__laradumpsLensLivewire) return;
    window.__laradumpsLensLivewire = [];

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
