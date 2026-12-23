import type { ProfileEntry } from '@/store/profile';
import { parseFn, shortClass, shortMethod } from '@shared/profile';

export {
    typeColors,
    typeLabels,
    entryBarColor,
    legendDotColor,
    formatDuration,
    parseFn,
    shortClass,
    shortMethod,
    entryLabel,
    slowThresholdMs
} from '@shared/profile';

// Extract class name from a method entry (for grouping header)
export const entryClass = (entry: ProfileEntry): string | null => {
    if (entry.type !== 'method' || !entry.metadata?.function) return null;
    const parsed = parseFn(entry.metadata.function as string);
    return parsed ? shortClass(parsed.className) : null;
};

// Label shown when inside a class group — only the method name, no class prefix
export const entryMethodName = (entry: ProfileEntry): string => {
    if (entry.type === 'method' && entry.metadata?.function) {
        const parsed = parseFn(entry.metadata.function as string);
        if (parsed) return shortMethod(parsed.method);
    }
    return entry.name;
};

// Split a profile label like "POST /track-ads" into an HTTP method + path.
export const parseLabel = (label: string): { method: string | null; path: string } => {
    if (!label) return { method: null, path: '' };
    const m = label.match(/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+(.+)$/i);
    if (m) return { method: m[1].toUpperCase(), path: m[2] };
    return { method: null, path: label };
};

export const httpMethodColor = (method: string): string => {
    switch (method) {
        case 'GET':
            return 'bg-sky-500/15 text-sky-400';
        case 'POST':
            return 'bg-emerald-500/15 text-emerald-400';
        case 'PUT':
        case 'PATCH':
            return 'bg-amber-500/15 text-amber-400';
        case 'DELETE':
            return 'bg-red-500/15 text-red-400';
        default:
            return 'bg-base-content/10 text-base-content/60';
    }
};

// Same hues as httpMethodColor, text only: lists read lighter without a badge per row.
export const httpMethodText = (method: string): string => {
    switch (method) {
        case 'GET':
            return 'text-sky-400';
        case 'POST':
            return 'text-emerald-400';
        case 'PUT':
        case 'PATCH':
            return 'text-amber-400';
        case 'DELETE':
            return 'text-red-400';
        default:
            return 'text-base-content/60';
    }
};
