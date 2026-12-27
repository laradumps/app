const OLD_FADE = 60;
const NEW_REVEAL = 200;
const REVEAL_START = 0.25;
const EASING = 'cubic-bezier(.25,.6,.35,1)';

export const motionScale = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ld-k')) || 0;

const isInline = (element: Element) => getComputedStyle(element).display === 'inline';

const holdsText = (element: Element) =>
    Array.from(element.childNodes).some(
        (node) =>
            node.textContent?.trim() &&
            (node.nodeType === Node.TEXT_NODE || (node instanceof HTMLElement && isInline(node)))
    );

function visibleTextBlocks(root: Element, bottom: number): Element[] {
    const blocks: Element[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, (node) => {
        const element = node as Element;
        const { top, height } = element.getBoundingClientRect();
        if (height && top > bottom) return NodeFilter.FILTER_REJECT;
        if (!holdsText(element)) return NodeFilter.FILTER_SKIP;
        blocks.push(element);
        return NodeFilter.FILTER_REJECT;
    });
    while (walker.nextNode());
    return blocks;
}

export function useScreenMotion() {
    let startLeaving: (() => void) | undefined;
    let finishLeaving: (() => void) | undefined;

    const onLeave = (el: Element, done: () => void) => {
        finishLeaving?.();
        const element = el as HTMLElement;
        const style = element.getAttribute('style');
        let fade: Animation | undefined;
        element.dataset.ldLeaving = '';

        const finish = () => {
            if (finishLeaving !== finish) return;
            startLeaving = finishLeaving = undefined;
            fade?.cancel();
            delete element.dataset.ldLeaving;
            if (style === null) element.removeAttribute('style');
            else element.setAttribute('style', style);
            done();
        };
        const start = () => {
            if (startLeaving !== start) return;
            startLeaving = undefined;
            const k = motionScale();
            const stage = element.parentElement;
            const origin = element.offsetParent?.getBoundingClientRect();
            if (!k || !stage || !origin) return finish();

            const { left, top } = stage.getBoundingClientRect();
            const { clientWidth, clientHeight, scrollTop } = stage;
            const height = element.offsetHeight;
            Object.assign(element.style, {
                position: 'absolute',
                left: `${left - origin.left}px`,
                top: `${top - origin.top - scrollTop}px`,
                width: `${clientWidth}px`,
                height: `${height}px`,
                clipPath: `inset(${scrollTop}px 0 ${Math.max(0, height - scrollTop - clientHeight)}px)`,
                pointerEvents: 'none'
            });
            fade = element.animate({ opacity: [1, 0] }, { duration: OLD_FADE * k, fill: 'forwards' });
            fade.onfinish = finish;
        };
        startLeaving = start;
        finishLeaving = finish;
        queueMicrotask(start);
    };

    const onEnter = (el: Element, done: () => void) => {
        startLeaving?.();
        const k = motionScale();
        if (!k) return done();

        const duration = NEW_REVEAL * k;
        const bottom = el.parentElement?.getBoundingClientRect().bottom ?? window.innerHeight;
        for (const block of visibleTextBlocks(el, bottom)) {
            block.animate(
                {
                    transform: ['translateY(-7px) scaleX(.76)', 'translateY(-7px) scaleX(.76)', 'none'],
                    transformOrigin: ['0 0', '0 0', '0 0'],
                    offset: [0, REVEAL_START, 1],
                    easing: ['linear', EASING]
                },
                { duration }
            );
        }
        el.animate({ opacity: [0, 0, 0.22, 0.7, 1], offset: [0, REVEAL_START, 0.45, 0.75, 1] }, { duration }).onfinish =
            done;
    };

    return { onLeave, onEnter, onLeaveCancelled: () => finishLeaving?.() };
}
