import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import type { Payload } from '@ui/types/Payload';
import { useCurrentProject } from '@ui/stores/current-project';
import { projectKey, sameProject } from '@shared/project-path';
import { oldestOverCap } from '@ui/utils/screenCap';
import { dropOldest, dropOldestLogs } from '@/utils/pagedBuckets';
import { forgetActivity } from '@/utils/projectActivity';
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

export const EDITS = ['label', 'context', 'color', 'screen', 'json_validate', 'validate'];
export const NOT_DUMPS = [...EDITS, 'clear', 'log_application', 'profiler'];

export const useProjectShelfStore = defineStore('projectShelf', {
    state: () => ({
        shown: projectKey(useCurrentProject().projectInfo?.path),
        settled: false,
        unseen: {} as Record<string, number>,
        senders: [] as string[],
        opened: [] as string[],
        shelves: markRaw(new Map<string, Shelf>())
    }),
    getters: {
        rail(state): string[] {
            const { shown, opened } = state;
            return shown && !opened.includes(shown) ? [...opened, shown] : opened;
        }
    },
    actions: {
        keepOnRail(path: string) {
            if (path && !this.opened.includes(path)) this.opened.push(path);
        },
        owns(content: Payload): boolean {
            const path = projectKey(content.application_path);
            if (!path || content.origin) return true;
            this.shown ||= path;
            if (!this.senders.includes(path)) this.senders.push(path);
            this.keepOnRail(path);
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
            this.keepOnRail(this.shown);
            this.keepOnRail(key);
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
        dumpsOn(path: string, screen?: string): Payload[] {
            const { messages = [], view } = this.shelves.get(projectKey(path)) ?? {};
            const seen = new Set<string>();
            const labels = new Map(
                messages
                    .filter(({ channel }) => channel === 'label')
                    .map(({ content }) => [content.id, content.with_label])
            );
            return [
                ...(view?.payload.filter((dump) => !screen || dump.to_screen?.screen_name === screen) ?? []),
                ...messages
                    .filter(
                        (held) =>
                            !NOT_DUMPS.includes(held.channel) && (!screen || held.to_screen.screen_name === screen)
                    )
                    .map(({ content }) => content)
            ]
                .filter(({ fp }) => !fp || (!seen.has(fp) && seen.add(fp)))
                .map((dump) => (labels.has(dump.id) ? { ...dump, with_label: labels.get(dump.id)! } : dump));
        },
        heldOf(path: string, type: 'log_application' | 'profiler'): Payload[] {
            const { messages = [] } = this.shelves.get(projectKey(path)) ?? {};
            return messages.filter(({ channel }) => channel === type).map(({ content }) => content);
        },
        remove(path: string, id: string): string | undefined {
            const shelf = this.shelves.get(projectKey(path));
            if (!shelf) return;
            const dump =
                shelf.view?.payload.find((item) => item.id === id) ??
                shelf.messages.find(({ content }) => content.id === id)?.content;
            if (shelf.view) shelf.view.payload = shelf.view.payload.filter((item) => item.id !== id);
            shelf.messages = shelf.messages.filter(({ content }) => content.id !== id);
            return dump?.to_screen?.screen_name;
        },
        drop(path: string) {
            const key = projectKey(path);
            forgetActivity(key);
            this.shelves.delete(key);
            delete this.unseen[key];
            this.senders = this.senders.filter((sender) => sender !== key);
            this.opened = this.opened.filter((other) => other !== key);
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
