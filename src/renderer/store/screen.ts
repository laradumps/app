import { defineStore } from 'pinia';
import { ScreenPayload } from '@ui/types/Payload';
import { usePayloadStore } from '@ui/stores/payload';

export type Screen = ScreenPayload;

type State = {
    screen: string;
    screens: Screen[];
    pinned: string;
    detached: string[];
};

export const useScreenStore = defineStore('screen', {
    state: (): State => ({
        screen: 'home',
        screens: [],
        pinned: '',
        detached: []
    }),
    actions: {
        markDetached(screenName: string) {
            if (!this.detached.includes(screenName)) {
                this.detached.push(screenName);
            }
        },
        unmarkDetached(screenName: string) {
            this.detached = this.detached.filter((name) => name !== screenName);
        },
        hasDetachedWindow(screenName: string): boolean {
            return this.detached.includes(screenName);
        },
        activeScreen(value: string) {
            this.screen = value;
            usePayloadStore().showScreen(value);
        },
        remove(screenName: string) {
            this.screens = this.screens.filter((screenPayload) => screenPayload.screen_name !== screenName);
        },
        pin(screen: string) {
            this.screens = this.screens.map((screenPayload) => ({
                ...screenPayload,
                pinned: screenPayload.screen_name === screen && screen !== this.pinned
            }));
            this.pinned = screen;
        },
        add(screen: ScreenPayload) {
            const exists = this.screens.some((screenPayload) => screenPayload.screen_name === screen.screen_name);

            if (!exists) {
                const screenData: Screen = { ...screen };

                if (screen.screen_name === 'home') {
                    this.screens.unshift(screenData);
                    return;
                }

                this.screens.push(screenData);
            }
        },
        clearAll() {
            this.screens = [];
            this.screen = 'home';
            this.detached = [];
        },
        allVisible() {
            return this.screens.filter((screen: ScreenPayload) => screen.visible);
        },
        all() {
            return this.screens;
        },
        get(screenName: string) {
            return (
                this.screens.find((screenPayload: ScreenPayload) => screenPayload.screen_name === screenName) || null
            );
        },
        show(screenName: string) {
            this.screens = this.screens.map((screen: ScreenPayload) => {
                if (screen.screen_name === screenName) {
                    return { ...screen, visible: true };
                }
                return screen;
            });
        },
        hidden(screenName: string) {
            this.screens = this.screens.map((screen: ScreenPayload) => {
                if (screen.screen_name === screenName) {
                    return { ...screen, visible: false };
                }
                return screen;
            });
        },
        getNext(screenName: string) {
            const index = this.screens.findIndex((screen: ScreenPayload) => screen.screen_name === screenName);
            if (index === -1) return null;

            const others = [...this.screens.slice(index + 1), ...this.screens.slice(0, index)];
            return others.find((screen: ScreenPayload) => screen.visible) || null;
        },
        reorder(fromName: string, toName: string, position: 'before' | 'after') {
            if (fromName === toName) return;
            const fromIndex = this.screens.findIndex((s) => s.screen_name === fromName);
            const targetIndex = this.screens.findIndex((s) => s.screen_name === toName);
            if (fromIndex === -1 || targetIndex === -1) return;

            const next = [...this.screens];
            const [moved] = next.splice(fromIndex, 1);
            const newTargetIndex = next.findIndex((s) => s.screen_name === toName);
            const insertAt = position === 'before' ? newTargetIndex : newTargetIndex + 1;
            next.splice(insertAt, 0, moved);
            this.screens = next;
        },
        setOrder(names: string[]) {
            const index = new Map(names.map((name, i) => [name, i]));
            this.screens = [...this.screens].sort(
                (a, b) => (index.get(a.screen_name) ?? Number.MAX_SAFE_INTEGER) - (index.get(b.screen_name) ?? Number.MAX_SAFE_INTEGER)
            );
        }
    }
});
