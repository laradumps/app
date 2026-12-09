export type UpdateStatus = 'idle' | 'checking' | 'up_to_date' | 'available' | 'downloading' | 'ready' | 'error';

export type UpdateActionMode = 'normal' | 'beta' | 'restore4x';

export interface NormalizedDownloadProgress {
    percent: number;
    transferredBytes: number;
    totalBytes: number;
}

export const GITHUB_RELEASES_URL = 'https://github.com/laradumps/app/releases';

export const formatUpdateBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const normalizeDownloadProgress = (raw: unknown): NormalizedDownloadProgress => {
    const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const rawTransferred = Number(source.transferredBytes ?? source.transferred ?? 0);
    const rawTotal = Number(source.totalBytes ?? source.total ?? 0);
    const transferredBytes = Number.isFinite(rawTransferred) && rawTransferred > 0 ? rawTransferred : 0;
    const totalBytes = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : 0;

    let percent = Number(source.percent ?? 0);
    if (!Number.isFinite(percent)) percent = 0;

    if (totalBytes > 0 && transferredBytes > 0) {
        const computed = (transferredBytes / totalBytes) * 100;
        if (percent <= 1 && computed > 5) {
            percent = computed;
        }
    } else if (percent > 0 && percent < 1) {
        percent *= 100;
    }

    return {
        percent: Math.min(100, Math.max(0, Math.round(percent))),
        transferredBytes,
        totalBytes
    };
};

export const buildUpdateDiagnostics = (params: {
    appVersion?: string | null;
    platform: string;
    channel: string;
    status: UpdateStatus;
    targetVersion?: string | null;
    error?: string | null;
}): string => {
    const lines = [
        `LaraDumps: ${params.appVersion || 'unknown'}`,
        `Platform: ${params.platform}`,
        `Channel: ${params.channel}`,
        `Updater state: ${params.status}`
    ];

    if (params.targetVersion) {
        lines.push(`Target version: ${params.targetVersion}`);
    }

    if (params.error) {
        lines.push(`Last error: ${params.error}`);
    }

    return lines.join('\n');
};
