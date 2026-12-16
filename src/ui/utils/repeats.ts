export type RepeatInfo = { count: number; first: number; requests: number; last_request: string; times: number[] };

const MAX_TIMES = 60;

const ms = (value: Date | string | number | undefined): number => new Date(value ?? Date.now()).getTime() || Date.now();

export function mergeRepeat(
    previous: RepeatInfo | undefined,
    firstAt: Date | string | number | undefined,
    firstRequest: string | undefined,
    at: Date | string | number | undefined,
    n: number,
    request: string | undefined
): RepeatInfo {
    const base = previous ?? {
        count: 1,
        first: ms(firstAt),
        requests: 1,
        last_request: firstRequest ?? '',
        times: [ms(firstAt)]
    };
    const now = ms(at);
    const newRequest = !!request && request !== base.last_request;

    return {
        count: base.count + Math.max(1, n),
        first: base.first,
        requests: base.requests + (newRequest ? 1 : 0),
        last_request: newRequest ? request : base.last_request,
        times: [...base.times, now].slice(-MAX_TIMES)
    };
}

export function repeatBuckets(info: RepeatInfo, last: number, size = 12): number[] {
    const buckets = new Array(size).fill(0);
    const span = Math.max(1, last - info.first);
    for (const time of info.times) {
        buckets[Math.min(size - 1, Math.floor(((time - info.first) / span) * size))]++;
    }
    return buckets;
}
