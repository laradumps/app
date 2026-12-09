import { isDumpTree } from '@ui/utils/dumpTree';
import type { Mail } from './stores/mail';
import type { RequestRecord } from './request-tree';

export type LensException = { class: string; file: string; line: number; trace: string[] };
export type LensLog = {
    id: string;
    request_id: string;
    level: string;
    message: string;
    context: unknown;
    at: number | null;
    exception: LensException | null;
};
export type LensJob = {
    key: string;
    request_id: string;
    name: string;
    status: string;
    queued_at: number | null;
    started_at: number | null;
    ended_at: number | null;
    dump: unknown;
    exception: string;
    record_id: string | null;
    horizon: string | null;
};
export type LensMail = Mail & { id: string; request_id: string };
export type DataTab = 'dumps' | 'queries' | 'livewire' | 'inertia' | 'logs' | 'jobs' | 'mail' | 'brain' | 'http';

export const hasDump = (value: unknown) => value !== null && value !== '' && !(isDumpTree(value) && (value.ld as any)?.t === 'a' && !(value.ld as any).n);

export const logTime = (at: number | null) => (at === null ? '' : new Date(at * 1000).toLocaleTimeString([], { hour12: false }));

const JOB_STATUS: Record<string, { dot: string; text: string }> = {
    Queued: { dot: 'bg-warning', text: 'text-warning' },
    Processing: { dot: 'bg-primary', text: 'text-primary' },
    Processed: { dot: 'bg-success', text: 'text-success' },
    Failed: { dot: 'bg-error', text: 'text-error' }
};
export const jobStatusClasses = (status: string) => JOB_STATUS[status] ?? { dot: 'bg-base-content/40', text: 'text-muted' };

export const jobDuration = (job: LensJob) => {
    if (job.started_at === null || job.ended_at === null) return '';
    const ms = (job.ended_at - job.started_at) * 1000;
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
};

export const requestLabel = (requests: RequestRecord[], id: string) => {
    const r = requests.find((x) => x.id === id);
    if (!r) return 'an earlier request';
    return r.kind === 'job' ? `job ${r.path.split('\\').pop() || r.path}` : `${r.method} ${r.path}`;
};
