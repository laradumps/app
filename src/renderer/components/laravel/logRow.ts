import type { Log } from '@/store/logs';
import type { LevelBucket } from '@ui/utils/logLevel';

export const BUCKET_DOT: Record<LevelBucket, string> = {
    error: 'bg-error',
    warning: 'bg-warning',
    info: 'bg-info',
    debug: 'bg-base-content/35'
};

export const showOrigin = (log: Log) => {
    const { class_name, line } = log.ide_handle;
    return class_name !== 'empty' && !(class_name === 'unknown' && String(line) === '0');
};
