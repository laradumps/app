import { defineStore } from 'pinia';

let counter = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const MAX_TOASTS = 4;

type ToastType = 'info' | 'success' | 'error' | 'warning';

interface ToastAction {
    label: string;
    run: () => void;
}

interface Toast {
    id: number;
    message: string;
    type: ToastType;
    timeout: number;
    action?: ToastAction;
}

const clearTimer = (id: number) => {
    const timer = timers.get(id);
    if (timer) {
        clearTimeout(timer);
        timers.delete(id);
    }
};

export const useToastStore = defineStore('toast', {
    state: (): { toasts: Toast[] } => ({
        toasts: []
    }),
    getters: {
        all: (state) => state.toasts
    },
    actions: {
        show(message: string, type: ToastType = 'info', timeout?: number, action?: ToastAction): number {
            const duration = timeout ?? (type === 'error' ? 6000 : 2500);
            const existing = this.toasts.find((item) => item.message === message && item.type === type);
            if (existing) {
                clearTimer(existing.id);
                existing.timeout = duration;
                existing.action = action;
                if (duration > 0) {
                    timers.set(
                        existing.id,
                        setTimeout(() => this.hide(existing.id), duration)
                    );
                }
                return existing.id;
            }

            const id = ++counter;
            this.toasts.push({ id, message, type, timeout: duration, action });
            while (this.toasts.length > MAX_TOASTS) {
                const dropped = this.toasts.shift();
                if (dropped) clearTimer(dropped.id);
            }
            if (duration > 0) {
                timers.set(
                    id,
                    setTimeout(() => this.hide(id), duration)
                );
            }
            return id;
        },
        hide(id: number) {
            clearTimer(id);
            this.toasts = this.toasts.filter((t) => t.id !== id);
        },
        clear() {
            for (const id of timers.keys()) clearTimer(id);
            this.toasts = [];
        }
    }
});
