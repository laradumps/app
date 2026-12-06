export type LiveColumn = { key: string; label: string; format: string | null };

export const pick = (value: unknown, path: string | null): unknown => {
    if (!path) return value;
    let current: unknown = value;
    for (const part of path.split('.')) {
        if (current === null || typeof current !== 'object') return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current;
};

export const formatDuration = (seconds: number): string => {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}h ${pad(m)}m ${pad(s)}s` : m > 0 ? `${m}m ${pad(s)}s` : `${s}s`;
};

export const formatCell = (value: unknown, format: string | null): string => {
    if (value === null || value === undefined || value === '') return '—';
    if (format === 'duration' && typeof value === 'number') return formatDuration(value);
    if (format === 'datetime' && (typeof value === 'string' || typeof value === 'number')) {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleTimeString();
    }
    if (typeof value === 'boolean') return value ? 'yes' : 'no';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
};

export const columnsFor = (rows: unknown[], columns: LiveColumn[]): LiveColumn[] => {
    if (columns.length > 0) return columns;
    const first = rows.find((row) => row !== null && typeof row === 'object');
    return first ? Object.keys(first as object).map((key) => ({ key, label: key, format: null })) : [];
};
