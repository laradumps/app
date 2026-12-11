import type { RequestRecord } from './request-tree';

export type AiItem = {
    id: string;
    kind: string;
    title: string;
    detail?: string[];
    livewire?: { component: string; name: string; state: unknown };
};

export const AI_ITEM_LINES = 40;

const pad = (n: number) => String(n).padStart(2, '0');

const stamp = (seconds: number) => {
    const d = new Date(seconds * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const aiContext = (r: RequestRecord, markdown: string, item?: AiItem) => {
    const detail = item?.detail ?? [];
    const shown = detail.slice(0, AI_ITEM_LINES).map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line));
    return [
        `Lens context · ${r.method} ${r.path} · req ${r.id} · ${stamp(r.started_at)}`,
        ...(item ? [`Selected: ${item.kind} ${item.id} · ${item.title}`] : []),
        markdown,
        ...(shown.length ? ['```', ...shown, ...(detail.length > shown.length ? ['…'] : []), '```'] : []),
        '',
        `Full context: php artisan lens:context ${r.id}${item ? ` --item=${item.id}` : ''}`
    ].join('\n');
};

export const safePath = (path: string) => {
    const [base, query] = path.split('?', 2);
    if (!query) return base;
    return `${base}?${query
        .split('&')
        .map((pair) => `${pair.split('=')[0]}=…`)
        .join('&')}`;
};

export const copiedLabel = (chars: number) => `Copied ${chars >= 1000 ? `${(chars / 1000).toFixed(1)}k` : chars} chars`;
