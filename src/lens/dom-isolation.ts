const ISOLATED_EVENTS = [
    'click',
    'dblclick',
    'auxclick',
    'mousedown',
    'mouseup',
    'pointerdown',
    'pointerup',
    'pointermove',
    'touchstart',
    'touchend',
    'contextmenu',
    'focusin',
    'focusout',
    'keydown',
    'keyup',
    'keypress',
    'beforeinput',
    'input',
    'change',
    'submit',
    'wheel',
    'copy',
    'cut',
    'paste'
] as const;

export function isolateLensHost(host: HTMLElement): void {
    if (host.dataset.lensIsolated === '1') return;
    host.dataset.lensIsolated = '1';
    let downInside = false;

    for (const type of ISOLATED_EVENTS) {
        host.addEventListener(type, (event) => {
            if (type === 'mousedown') downInside = true;
            event.stopPropagation();
        });
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('mousedown', () => (downInside = false), true);
        window.addEventListener(
            'click',
            (event) => {
                if (downInside && !event.composedPath().includes(host)) {
                    event.stopImmediatePropagation();
                }
                downInside = false;
            },
            true
        );
    }
}

export function keepAttributes<T>(element: Element, names: string[], run: () => T): T {
    const before = names.map((name) => element.getAttribute(name));
    const result = run();
    names.forEach((name, i) =>
        before[i] === null ? element.removeAttribute(name) : element.setAttribute(name, before[i])
    );
    return result;
}
