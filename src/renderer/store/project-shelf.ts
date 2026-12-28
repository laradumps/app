import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import type { Payload } from '@ui/types/Payload';
import { useCurrentProject } from '@ui/stores/current-project';
import { projectKey, sameProject } from '@ui/utils/projectPath';
import { oldestOverCap } from '@ui/utils/screenCap';
import { dropOldest, dropOldestLogs } from '@/utils/pagedBuckets';
import type { Log } from '@/store/logs';
import type { Profile } from '@/store/profile';
import type { Screen } from '@/store/screen';

export type ProjectView = {
    payload: Payload[];
    logs: Record<string, Log>;
    incoming: Record<string, Log>;
    profiles: Record<string, Profile>;
    selectedProfileId: string | null;
    screens: Screen[];
    screen: string;
    search: string;
    colors: string[];
};

export type HeldMessage = { channel: string; content: Payload; to_screen: { screen_name: string } };

type Shelf = { messages: HeldMessage[]; view: ProjectView | null };

const EDITS = ['label', 'context', 'color', 'screen', 'json_validate', 'validate'];

export const useProjectShelfStore = defineStore('projectShelf', {
    state: () => ({
        shown: projectKey(useCurrentProject().projectInfo?.path),
        settled: false,
        unseen: {} as Record<string, number>,
        senders: [] as string[],
        shelves: markRaw(new Map<string, Shelf>())
    }),
    getters: {
        rail(state): string[] {
            const { shown, senders } = state;
            return shown && !senders.includes(shown) ? [...senders, shown] : senders;
        }
    },
    actions: {
        owns(content: Payload): boolean {
            const path = projectKey(content.application_path);
            if (!path || content.origin) return true;
            this.shown ||= path;
            if (!this.senders.includes(path)) this.senders.push(path);
            if (path !== this.shown) return false;
            this.settled = true;
            return true;
        },
        hold(channel: string, content: Payload, limit: number): boolean {
            const path = projectKey(content.application_path);
            const isNew = !this.shelves.has(path);
            const shelf = this.shelves.get(path) ?? { messages: [], view: null };
            this.shelves.set(path, shelf);

            if (channel === 'clear') {
                shelf.messages = [];
                if (shelf.view) shelf.view = { ...shelf.view, payload: [], logs: {}, incoming: {}, profiles: {} };
                this.unseen[path] = 0;
                return isNew;
            }

            const edit = EDITS.includes(channel);
            const screen = edit ? channel : (content.to_screen?.screen_name ?? channel);
            const oldest = oldestOverCap(shelf.messages, screen, limit);
            if (oldest !== -1) shelf.messages.splice(oldest, 1);

            content.held_at = new Date();
            shelf.messages.push({ channel, content: markRaw(content), to_screen: { screen_name: screen } });
            if (!edit) this.unseen[path] = (this.unseen[path] ?? 0) + 1;
            return isNew;
        },
        park(view: ProjectView) {
            this.shelves.set(this.shown, { messages: [], view });
            this.unseen[this.shown] = 0;
        },
        take(path: string): Shelf {
            const key = projectKey(path);
            const shelf = this.shelves.get(key) ?? { messages: [], view: null };
            this.shelves.delete(key);
            delete this.unseen[key];
            this.shown = key;
            this.settled = true;
            return shelf;
        },
        holderOf(id: string): string | undefined {
            for (const [path, { messages, view }] of this.shelves) {
                if (messages.some(({ content }) => content.id === id) || view?.payload.some((dump) => dump.id === id)) {
                    return path;
                }
            }
        },
        drop(path: string) {
            const key = projectKey(path);
            this.shelves.delete(key);
            delete this.unseen[key];
            this.senders = this.senders.filter((sender) => sender !== key);
            if (sameProject(path, this.shown)) this.shown = '';
        },
        trim(max: number): boolean {
            let trimmed = false;
            for (const shelf of this.shelves.values()) {
                const { messages, view } = shelf;
                const waiting = view ? Object.keys(view.incoming).length : 0;
                const biggest = Math.max(
                    messages.length,
                    view?.payload.length ?? 0,
                    Object.keys(view?.logs ?? {}).length,
                    Object.keys(view?.profiles ?? {}).length
                );
                if (biggest <= max && !waiting) continue;

                trimmed = true;
                shelf.messages = messages.slice(-max);
                if (!view) continue;
                view.payload = view.payload.slice(-max);
                view.incoming = {};
                dropOldestLogs(view.logs, max);
                dropOldest(view.profiles, max, (profile) => profile.date_time, view.selectedProfileId);
            }
            return trimmed;
        }
    }
});
