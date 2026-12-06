import type { LensJob } from './records';

export const jobHorizonUrl = (job: LensJob) => {
    if (!job.horizon) return null;
    const id = encodeURIComponent(job.key);
    if (job.status === 'Failed') return `${job.horizon}/failed/${id}`;
    return `${job.horizon}/jobs/${job.status === 'Processed' ? 'completed' : 'pending'}/${id}`;
};
