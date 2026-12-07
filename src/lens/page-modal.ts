type Box = { width: number; height: number };

export type ModalProbe = {
    hit: () => Element | null;
    box: (el: Element) => Box;
    fixed: (el: Element) => boolean;
    viewport: () => Box;
};

const COVER = 0.9;

export const coveringLayer = (probe: ModalProbe): Element | null => {
    const view = probe.viewport();
    for (let el = probe.hit(); el?.parentElement?.parentElement; el = el.parentElement) {
        const box = probe.box(el);
        if (box.width < view.width * COVER || box.height < view.height * COVER) continue;
        if (probe.fixed(el)) return el;
    }
    return null;
};

export const watchPageModal = (
    host: Element | null,
    active: () => boolean,
    onChange: (open: boolean) => void
): { check: () => void; stop: () => void } => {
    const probe: ModalProbe = {
        hit: () =>
            document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 3).find((el) => el !== host) ?? null,
        box: (el) => el.getBoundingClientRect(),
        fixed: (el) => getComputedStyle(el).position === 'fixed',
        viewport: () => ({ width: window.innerWidth, height: window.innerHeight })
    };
    const covered = () => active() && coveringLayer(probe) !== null;
    let open = false;
    let frame = 0;
    const run = () => {
        frame = 0;
        const next = covered();
        if (next !== open) onChange((open = next));
    };
    run();
    const observer = new MutationObserver(() => {
        if (!frame) frame = requestAnimationFrame(run);
    });
    const observe = () =>
        observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['class', 'style', 'open', 'hidden']
        });
    if (document.body) observe();
    else document.addEventListener('DOMContentLoaded', observe, { once: true });
    return {
        check: run,
        stop: () => {
            document.removeEventListener('DOMContentLoaded', observe);
            observer.disconnect();
            if (frame) cancelAnimationFrame(frame);
        }
    };
};
