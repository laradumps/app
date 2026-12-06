type Handler = (...args: any[]) => void;

export function createFrameQueue(onIdle?: () => void, idleMs = 2000) {
    const queue: Array<() => void> = [];
    let frame = 0;
    let posted = false;
    let channel: MessageChannel | undefined;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        posted = false;
        if (!queue.length) return;
        for (const run of queue.splice(0)) {
            try {
                run();
            } catch (error) {
                console.error(error);
            }
        }
        if (!onIdle) return;
        clearTimeout(idleTimer);
        idleTimer = setTimeout(onIdle, idleMs);
    };

    const flushSoon = () => {
        if (posted) return;
        posted = true;
        if (!channel) {
            channel = new MessageChannel();
            channel.port1.onmessage = flush;
        }
        channel.port2.postMessage(0);
    };

    const wrap =
        <T extends Handler>(handler: T): T =>
        ((...args: any[]) => {
            queue.push(() => handler(...args));
            if (document.hidden) return flushSoon();
            if (!frame) frame = requestAnimationFrame(flush);
        }) as T;

    return { wrap, flush };
}
