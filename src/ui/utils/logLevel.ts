type LevelColor = 'success' | 'warning' | 'info' | 'error' | 'neutral';

const colorClasses: Record<LevelColor, { text: string; dot: string }> = {
    success: { text: 'text-success', dot: 'bg-success' },
    warning: { text: 'text-warning', dot: 'bg-warning' },
    info: { text: 'text-info', dot: 'bg-info' },
    error: { text: 'text-error', dot: 'bg-error' },
    neutral: { text: 'text-base-content/80', dot: 'bg-base-content/40' }
};

const levelColorMap: Record<string, LevelColor> = {
    error: 'error',
    critical: 'error',
    alert: 'error',
    emergency: 'error',
    warning: 'warning',
    notice: 'success',
    info: 'info',
    debug: 'neutral'
};

export const levelClasses = (level: string) =>
    colorClasses[levelColorMap[String(level || '').toLowerCase()] ?? 'neutral'];

export const LEVEL_BUCKETS = ['error', 'warning', 'info', 'debug'] as const;
export type LevelBucket = (typeof LEVEL_BUCKETS)[number];

const bucketMap: Record<string, LevelBucket> = {
    error: 'error',
    critical: 'error',
    alert: 'error',
    emergency: 'error',
    warning: 'warning',
    notice: 'info',
    info: 'info'
};

export const levelBucket = (level: string): LevelBucket => bucketMap[String(level || '').toLowerCase()] ?? 'debug';

export const filterableLevels = (counts: Record<LevelBucket, number>, active: LevelBucket | null): LevelBucket[] =>
    LEVEL_BUCKETS.filter((bucket) => counts[bucket] > 0 || bucket === active);
