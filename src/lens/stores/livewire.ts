import { defineStore } from 'pinia';
import { useSettingsStore } from '@ui/stores/settings';
import type { LivewireEntry } from '../livewire-collector';

export type LivewireComponent = {
    id: string;
    name: string;
    action: 'update' | 'mount';
    updates: Record<string, unknown>;
    calls: { method: string; params: unknown[] }[];
    changes: Record<string, [unknown, unknown]>;
    state: Record<string, unknown> | null;
    errors: Record<string, string[]>;
    dispatches: { name: string; params?: unknown }[];
    size: number | string;
};

export type LivewireRequest = {
    id: string;
    sent_at: number | null;
    components: LivewireComponent[];
    request_id?: string;
};

export const useLivewireStore = defineStore('livewire', {
    state: () => ({
        requests: [] as LivewireRequest[]
    }),
    actions: {
        trim() {
            const limit = useSettingsStore().settings.limit_dumps || 500;
            if (this.requests.length > limit) this.requests.splice(0, this.requests.length - limit);
        },
        live(entry: LivewireEntry) {
            const component: LivewireComponent = {
                id: entry.id,
                name: entry.name,
                action: entry.mount ? 'mount' : 'update',
                updates: entry.updates,
                calls: entry.calls,
                changes: entry.changes,
                state: entry.state,
                errors: entry.errors,
                dispatches: entry.dispatches,
                size: entry.size
            };
            this.requests.push({
                id: `live:${entry.request ?? entry.at}:${entry.id}`,
                sent_at: entry.at / 1000,
                request_id: entry.request ?? undefined,
                components: [component]
            });
            this.trim();
        },
        clear() {
            this.requests = [];
        },
        recycle(maxItems: number) {
            if (this.requests.length > maxItems) {
                this.requests.splice(0, this.requests.length - maxItems);
            }
        }
    }
});
