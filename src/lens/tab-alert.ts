import { LENS_FAVICON } from './icon.ts';

export type Unseen = { requests: number; dumps: number; errors: number };

const TITLE = 'LaraDumps Lens';

export const alertTitle = (unseen: Unseen, blink: boolean): string => {
    if (unseen.requests === 0) return TITLE;
    if (!blink) return `(${unseen.requests}) ${TITLE}`;
    const parts = [`${unseen.requests} ${unseen.requests === 1 ? 'request' : 'requests'}`];
    if (unseen.dumps > 0) parts.push(`${unseen.dumps} ${unseen.dumps === 1 ? 'dump' : 'dumps'}`);
    if (unseen.errors > 0) parts.push(`${unseen.errors} ${unseen.errors === 1 ? 'error' : 'errors'}`);
    return `● ${parts.join(', ')}`;
};

const favicon = (dot: string | null) =>
    'data:image/svg+xml,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${LENS_FAVICON}` +
            (dot ? `<circle cx="800" cy="224" r="210" fill="${dot}" stroke="#fff" stroke-width="40"/>` : '') +
            '</svg>'
    );

let unseen: Unseen = { requests: 0, dumps: 0, errors: 0 };
let timer: ReturnType<typeof setInterval> | null = null;
let blink = false;
let icon: HTMLLinkElement | null = null;

const setIcon = (href: string) => {
    if (!icon) {
        icon = document.createElement('link');
        icon.rel = 'icon';
        document.head.appendChild(icon);
    }
    if (icon.href !== href) icon.href = href;
};

const render = () => {
    document.title = alertTitle(unseen, blink);
    setIcon(favicon(unseen.requests === 0 ? null : unseen.errors > 0 ? '#ef4444' : '#22c55e'));
    navigator.setAppBadge?.(unseen.requests).catch(() => {});
};

const clear = () => {
    if (document.hidden) return;
    if (timer) clearInterval(timer);
    timer = null;
    blink = false;
    unseen = { requests: 0, dumps: 0, errors: 0 };
    render();
};

export function startTabAlert() {
    render();
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('focus', clear);
}

export function noteUnseen(record: {
    status?: number;
    summary?: { counts?: Partial<Record<string, number>>; failed?: number };
}) {
    if (!document.hidden) return;
    unseen = {
        requests: unseen.requests + 1,
        dumps: unseen.dumps + (record.summary?.counts?.dumps ?? 0),
        errors: unseen.errors + ((record.status ?? 0) >= 500 ? 1 : 0) + (record.summary?.failed ?? 0)
    };
    timer ??= setInterval(() => {
        blink = !blink;
        render();
    }, 2000);
    render();
}
