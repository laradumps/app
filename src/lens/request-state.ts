import { computed, ref, watch, type Ref } from 'vue';
import type { RequestRecord } from './request-tree';

const readIds = (key: string) => {
    try {
        return new Set<string>(JSON.parse(sessionStorage.getItem(key) ?? '[]'));
    } catch {
        return new Set<string>();
    }
};
const saveIds = (key: string, ids: Set<string>) => {
    try {
        sessionStorage.setItem(key, JSON.stringify([...ids]));
    } catch {}
};

export function useReadState(page: string, opts: { requests: Ref<RequestRecord[]>; shown: Ref<RequestRecord[]>; selected: Ref<string | null>; fetched: Ref<boolean> }) {
    const key = `laradumps.lens.seen.${page}`;
    const seen = ref(readIds(key));
    const unread = computed(() => new Set(opts.shown.value.filter((r) => r.kind !== 'job' && !seen.value.has(r.id)).map((r) => r.id)));
    const markRead = (ids: string[], read = true) => {
        const next = new Set(seen.value);
        for (const id of ids) read ? next.add(id) : next.delete(id);
        seen.value = next;
        saveIds(key, next);
    };
    watch(opts.fetched, (done) => done && markRead(opts.requests.value.map((r) => r.id)), { once: true });
    watch(opts.selected, (id) => id && opts.fetched.value && markRead([id]));
    return { seen, unread, markRead };
}

export function useClearedIds(page: string) {
    const key = `laradumps.lens.cleared.${page}`;
    const cleared = readIds(key);
    return {
        cleared,
        addCleared: (ids: string[]) => {
            for (const id of ids) cleared.add(id);
            saveIds(key, cleared);
        }
    };
}

const PAUSE_COOKIE = 'laradumps_lens_off';

export function useLensPause() {
    const lensPaused = ref(document.cookie.split('; ').includes(`${PAUSE_COOKIE}=1`));
    const togglePause = () => {
        lensPaused.value = !lensPaused.value;
        document.cookie = lensPaused.value ? `${PAUSE_COOKIE}=1; path=/; SameSite=Lax; max-age=31536000` : `${PAUSE_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
    };
    return { lensPaused, togglePause };
}
