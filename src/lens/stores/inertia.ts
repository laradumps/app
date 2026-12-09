import { defineStore } from 'pinia';
import { useSettingsStore } from '@ui/stores/settings';
import type { InertiaEntry } from '../inertia-collector';

export const useInertiaStore = defineStore('inertia', {
    state: () => ({
        visits: [] as InertiaEntry[]
    }),
    actions: {
        live(entry: InertiaEntry) {
            this.visits.push(entry);
            const limit = useSettingsStore().settings.limit_dumps || 500;
            if (this.visits.length > limit) this.visits.splice(0, this.visits.length - limit);
        },
        clear() {
            this.visits = [];
        }
    }
});
