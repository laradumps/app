export const typeColors: Record<string, string> = {
    app: 'bg-blue-600',
    event: 'bg-green-400',
    sql: 'bg-orange-500',
    eloquent: 'bg-orange-400',
    view: 'bg-emerald-600',
    controller: 'bg-cyan-500',
    http: 'bg-purple-500',
    cache: 'bg-yellow-500',
    job: 'bg-pink-500',
    method: 'bg-blue-500'
};

export const typeLabels: Record<string, string> = {
    app: 'App',
    event: 'Events',
    sql: 'SQL',
    eloquent: 'Eloquent',
    view: 'View',
    controller: 'Controller',
    http: 'HTTP',
    cache: 'Cache',
    job: 'Jobs',
    method: 'Method'
};

export const isAppBoundary = (entry: { type: string; name: string }): boolean =>
    entry.type === 'app' && (entry.name === 'app(start)' || entry.name === 'app(end)');

export const entryBarColor = (entry: { type: string; name: string }): string =>
    isAppBoundary(entry) ? 'bg-base-content/20' : `${typeColors[entry.type]} hover:opacity-80`;

export const legendDotColor = (type: string): string => {
    if (type === 'app') return 'bg-base-content/20';
    return typeColors[type] || 'bg-gray-400';
};

export const formatDuration = (ms: number | null | undefined): string => {
    if (ms == null || Number.isNaN(ms)) return '-';
    if (ms < 1) return `${(ms * 1000).toFixed(0)}µs`;
    if (ms < 1000) return `${ms.toFixed(2)}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
};

export const parseFn = (fn: string): { sep: string; className: string; method: string } | null => {
    const sep = fn.includes('::') ? '::' : fn.includes('->') ? '->' : null;
    if (!sep) return null;
    const idx = fn.indexOf(sep);
    return { sep, className: fn.slice(0, idx), method: fn.slice(idx + sep.length) };
};

export const shortClass = (className: string): string => className.split('\\').pop() ?? className;

export const shortMethod = (method: string): string => method.split('\\').pop() ?? method;

export const entryLabel = (entry: {
    type: string;
    name: string;
    metadata?: Record<string, unknown> | null;
}): string => {
    if (entry.type === 'method' && entry.metadata?.function) {
        const parsed = parseFn(entry.metadata.function as string);
        if (parsed) {
            return `${shortClass(parsed.className)}${parsed.sep}${shortMethod(parsed.method)}`;
        }
    }
    return entry.name;
};

export const slowThresholdMs = (totalMs: number): number => Math.max(5, (totalMs ?? 0) * 0.05);
