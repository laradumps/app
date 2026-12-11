import type { RequestRecord } from './request-tree';

export const withPastRequest = (requests: RequestRecord[], rec: RequestRecord) => {
    if (requests.some((r) => r.id === rec.id)) return requests;
    const at = requests.findIndex((r) => r.started_at > rec.started_at);
    const next = [...requests];
    next.splice(at < 0 ? next.length : at, 0, rec);
    return next;
};

export const pageRequestsOf = (requests: RequestRecord[], backendIds: Set<string>) =>
    requests.some((r) => !backendIds.has(r.id)) ? requests.filter((r) => !backendIds.has(r.id)) : requests;
