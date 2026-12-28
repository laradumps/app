type Edges = Pick<DOMRect, 'left' | 'right' | 'bottom'>;

const WIDTH = 480;
const GAP = 6;
const LEFT_BELOW = 532;

export const pickerBox = (button: Edges, area: Edges) => {
    const width = Math.min(WIDTH, area.right - area.left - GAP * 2);
    const wanted = button.right - area.left < LEFT_BELOW ? button.left : button.right - width;
    const left = Math.max(area.left + GAP, Math.min(wanted, area.right - GAP - width));
    return { left: left - button.left, width, room: area.bottom - button.bottom - GAP * 2 };
};

const container = (element: HTMLElement): HTMLElement | null => {
    const { position } = getComputedStyle(element);
    if (position === 'fixed') return null;
    return position === 'absolute' ? (element.offsetParent as HTMLElement | null) : element.parentElement;
};

export const visibleArea = (element: HTMLElement): Edges => {
    const area = { left: 0, right: window.innerWidth, bottom: window.innerHeight };
    for (let parent = container(element); parent; parent = container(parent)) {
        if (getComputedStyle(parent).overflowX === 'visible') continue;
        const box = parent.getBoundingClientRect();
        area.left = Math.max(area.left, box.left);
        area.right = Math.min(area.right, box.right);
        area.bottom = Math.min(area.bottom, box.bottom);
    }
    return area;
};
