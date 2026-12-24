import type { RequestRecord } from './request-tree';

export const withPastRequest = (requests: RequestRecord[], rec: RequestRecord) => {
    if (requests.some((r) => r.id === rec.id)) return requests;
    const at = requests.findIndex((r) => r.started_at > rec.started_at);
    const next = [...requests];
    next.splice(at < 0 ? next.length : at, 0, rec);
    return next;
};

const NO_IDS = new Set<string>();

export const offPageIdsOf = (requests: RequestRecord[], backendIds: Set<string>) =>
    requests.some((r) => !backendIds.has(r.id)) ? backendIds : NO_IDS;

export const pageRequestsOf = (requests: RequestRecord[], backendIds: Set<string>) => {
    const offPage = offPageIdsOf(requests, backendIds);
    return requests.filter((r) => !offPage.has(r.id));
};

export const itemsInView = <T extends { request_id?: string | null }>(
    items: T[],
    selected: string | null,
    offPage: Set<string>
) => {
    if (selected) return items.filter((i) => i.request_id === selected);
    return offPage.size ? items.filter((i) => !offPage.has(i.request_id ?? '')) : items;
};
