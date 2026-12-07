import { ref } from 'vue';
import { toMail } from './stores/mail';
import { useBrainStore } from './stores/brains';
import type { LensJob, LensLog, LensMail } from './records';

export function useRecordData() {
    const brainStore = useBrainStore();
    const brainRuns = ref<Record<string, string>>({});
    const logs = ref<LensLog[]>([]);
    const mails = ref<LensMail[]>([]);
    const jobs = ref<LensJob[]>([]);
    const httpPayloads = ref<Record<string, any>[]>([]);
    const seenJobPayloads = new Set<string>();
    const keptIds = new Set<string>();

    const keep = (payload: Record<string, any>) => {
        if (keptIds.has(payload.id)) return true;
        if (payload.type === 'brain') {
            brainStore.addOrUpdateBrain(payload);
            brainRuns.value[String(payload.brain?.run_workflow_id)] = payload.request_id;
            return true;
        }
        if (payload.type === 'log_application') {
            const log = payload.log_application ?? {};
            keptIds.add(payload.id);
            logs.value.push({
                id: payload.id,
                request_id: payload.request_id,
                level: String(log.level ?? 'info'),
                message: String(log.message ?? ''),
                // Same shape LogView reads: the dumped HTML is the first entry.
                context: log.context?.[0] ?? null,
                at: typeof payload.sent_at === 'number' ? payload.sent_at : null,
                exception: log.exception?.class ? log.exception : null
            });
            return true;
        }
        if (payload.type === 'jobs') {
            if (seenJobPayloads.has(payload.id)) return true;
            seenJobPayloads.add(payload.id);
            const body = payload.jobs ?? {};
            const status = String(body.status ?? 'Queued');
            const at = typeof payload.sent_at === 'number' ? payload.sent_at : null;
            const key = body.job_id && body.job_id !== 'unknown' ? String(body.job_id) : String(payload.id);
            let job = jobs.value.find((j) => j.key === key);
            if (!job) {
                jobs.value.push({
                    key,
                    request_id: payload.request_id,
                    name: String(body.display_name ?? 'Job'),
                    status,
                    queued_at: null,
                    started_at: null,
                    ended_at: null,
                    dump: body.job?.[0] ?? null,
                    exception: '',
                    record_id: null,
                    horizon: null
                });
                job = jobs.value[jobs.value.length - 1];
            }
            if (job.status !== 'Failed') job.status = status;
            if (typeof body.horizon === 'string') job.horizon = body.horizon;
            if (status === 'Queued') job.queued_at = at;
            if (status === 'Processing') job.started_at = at;
            if (status === 'Processed' || status === 'Failed') job.ended_at = at;
            if (status === 'Failed') job.exception = String(body.exception_message ?? '');
            return true;
        }
        if (payload.type === 'mail') {
            keptIds.add(payload.id);
            mails.value.push({
                ...toMail(payload.mail ?? {}, payload.ide_handle, payload.context),
                id: payload.id,
                request_id: payload.request_id
            });
            return true;
        }
        if (payload.type === 'http') {
            keptIds.add(payload.id);
            httpPayloads.value.push(payload);
            return true;
        }
        return false;
    };

    const JOB_ORDER: Record<string, number> = { Queued: 0, Processing: 1, Processed: 2, Failed: 3 };
    const JOB_WAIT_SECONDS = 600;
    const waitingJobRequests = () => {
        const now = Date.now() / 1000;
        return [
            ...new Set(
                jobs.value
                    .filter(
                        (j) =>
                            (j.status === 'Queued' || j.status === 'Processing') &&
                            now - (j.queued_at ?? now) < JOB_WAIT_SECONDS
                    )
                    .map((j) => j.request_id)
            )
        ];
    };
    const applyJobUpdates = (updates: Record<string, unknown>, onRecord: (record: any) => void) => {
        for (const [requestId, lines] of Object.entries(updates)) {
            if (!Array.isArray(lines)) continue;
            for (const line of lines) {
                if (line?.record && typeof line.record === 'object') onRecord(line.record);
                const job = jobs.value.find((j) => j.request_id === requestId && j.key === line?.job_id);
                if (!job) continue;
                if (typeof line.record_id === 'string') job.record_id = line.record_id;
                const status = String(line.status);
                const at = typeof line.at === 'number' ? line.at : null;
                if (job.status !== 'Failed' && (JOB_ORDER[status] ?? 0) >= (JOB_ORDER[job.status] ?? 0))
                    job.status = status;
                if (status === 'Processing') job.started_at = at;
                if (status === 'Processed' || status === 'Failed') job.ended_at = at;
                if (status === 'Failed') job.exception = String(line.exception ?? '');
            }
        }
    };

    const drop = (ids: Set<string>, everything: boolean) => {
        const keep = (item: { request_id?: string | null }) =>
            item.request_id ? !ids.has(item.request_id) : !everything;
        logs.value = logs.value.filter(keep);
        mails.value = mails.value.filter(keep);
        jobs.value = jobs.value.filter(keep);
        httpPayloads.value = httpPayloads.value.filter(keep);
        brainRuns.value = Object.fromEntries(Object.entries(brainRuns.value).filter(([, id]) => !ids.has(id)));
    };

    return { brainStore, brainRuns, logs, mails, jobs, httpPayloads, keep, waitingJobRequests, applyJobUpdates, drop };
}
