type IpcListener = (event: any, ...args: any[]) => void;

export interface RawIpc {
    send(channel: string, ...args: any[]): void;
    invoke(channel: string, ...args: any[]): Promise<any>;
    listen(channel: string, dispatcher: IpcListener): void;
    unlisten(channel: string): void;
}

// contextBridge copies function arguments, so on() and off() do not see the same
// function in preload. The set stays here, next to the real listener.
export function createIpcApi(raw: RawIpc) {
    const buckets = new Map<string, Set<IpcListener>>();
    // once() wrapper -> listener the caller passed, so off(listener) can find it.
    const originals = new WeakMap<IpcListener, IpcListener>();

    const api = {
        send(channel: string, ...args: any[]) {
            raw.send(channel, ...args);
        },
        invoke(channel: string, ...args: any[]) {
            return raw.invoke(channel, ...args);
        },
        on(channel: string, listener: IpcListener) {
            let set = buckets.get(channel);
            if (!set) {
                raw.listen(channel, (event, ...args) => {
                    const current = buckets.get(channel);
                    if (!current) return;
                    for (const fn of [...current]) fn(event, ...args);
                });
                set = new Set();
                buckets.set(channel, set);
            }
            set.add(listener);
            return () => api.off(channel, listener);
        },
        once(channel: string, listener: IpcListener) {
            const wrapped: IpcListener = (event, ...args) => {
                api.off(channel, wrapped);
                listener(event, ...args);
            };
            originals.set(wrapped, listener);
            api.on(channel, wrapped);
            return () => api.off(channel, wrapped);
        },
        off(channel: string, listener: IpcListener) {
            const set = buckets.get(channel);
            if (!set) {
                raw.unlisten(channel);
                return;
            }
            if (!set.delete(listener)) {
                for (const fn of set) {
                    if (originals.get(fn) === listener) {
                        set.delete(fn);
                        break;
                    }
                }
            }
            if (set.size === 0) {
                buckets.delete(channel);
                raw.unlisten(channel);
            }
        },
        removeListener(channel: string, listener: IpcListener) {
            api.off(channel, listener);
        },
        removeAllListeners(channel: string) {
            buckets.delete(channel);
            raw.unlisten(channel);
        }
    };

    return api;
}
