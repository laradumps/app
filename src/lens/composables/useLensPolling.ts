import { onUnmounted, watch } from 'vue';

export const POLL_MS = 5000;
export const JOB_POLL_MS = 2000;
export const POLL_MAX_MS = 30000;

export function resolvePollBase(waitingJobsCount: number): number {
    return waitingJobsCount > 0 ? JOB_POLL_MS : POLL_MS;
}

export function resolveNextPollDelay(
    currentDelay: number,
    active: boolean,
    waitingJobsCount: number
): number {
    if (active) return resolvePollBase(waitingJobsCount);
    return Math.min(currentDelay * 2, POLL_MAX_MS);
}

export function useLensPolling(opts: {
    waitingCount: () => number;
    isActive: () => boolean;
    onTick: () => Promise<unknown>;
}) {
    let unmounted = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollDelay = POLL_MS;

    const pollBase = () => resolvePollBase(opts.waitingCount());

    const poll = async () => {
        pollTimer = null;
        const active = opts.isActive();
        if (active) {
            await opts.onTick();
            pollDelay = pollBase();
        } else {
            pollDelay = resolveNextPollDelay(pollDelay, false, opts.waitingCount());
        }
        if (!unmounted) pollTimer = setTimeout(poll, pollDelay);
    };

    const pollSoon = () => {
        if (unmounted) return;
        pollDelay = pollBase();
        if (pollTimer) clearTimeout(pollTimer);
        pollTimer = setTimeout(poll, pollDelay);
    };

    const stopPolling = () => {
        unmounted = true;
        if (pollTimer) clearTimeout(pollTimer);
        pollTimer = null;
    };

    watch(
        () => opts.waitingCount(),
        (count, before) => {
            if (count > (before ?? 0)) pollSoon();
        }
    );

    onUnmounted(() => {
        stopPolling();
    });

    return {
        poll,
        pollSoon,
        stopPolling
    };
}
