import { toRaw } from 'vue';
import { useColorStore } from '@ui/stores/colors';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';
import { projectKey, sameProject } from '@shared/project-path';
import { useLogStore } from '@/store/logs';
import { toProfile, useProfileStore, type Profile } from '@/store/profile';
import { useProjectShelfStore, type HeldMessage, type ProjectView } from '@/store/project-shelf';
import { useScreenStore, type Screen } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { useTailLogStore } from '@/store/tail-log';
import { useClearAll } from '@/composables/useClearAll';

const tab = (screen_name: string): Screen => ({
    screen_name,
    raise_in: 0,
    visible: true,
    pinned: false,
    new_window: false
});

export function useProjectShelf() {
    const shelfStore = useProjectShelfStore();
    const payloadStore = usePayloadStore();
    const logStore = useLogStore();
    const profileStore = useProfileStore();
    const screenStore = useScreenStore();
    const splitPanesStore = useSplitPanesStore();
    const tailLogStore = useTailLogStore();
    const searchStore = useGlobalSearchStore();
    const colorStore = useColorStore();
    const settingsStore = useSettingsStore();
    const { clear } = useClearAll();

    const currentView = (): ProjectView => ({
        payload: toRaw(payloadStore.payload),
        logs: toRaw(logStore.logs),
        incoming: toRaw(logStore.incoming),
        profiles: toRaw(profileStore.profiles),
        selectedProfileId: profileStore.selectedProfileId,
        screens: toRaw(screenStore.screens),
        screen: screenStore.screen,
        search: searchStore.search,
        colors: toRaw(colorStore.colors)
    });

    const inOwnPane = (name: string) =>
        screenStore.hasDetachedWindow(name) || splitPanesStore.splitConfig?.screenName === name;

    const show = (path: string): HeldMessage[] => {
        if (sameProject(path, shelfStore.shown)) return [];
        if (shelfStore.shown) shelfStore.park(currentView());
        const { messages, view } = shelfStore.take(path);

        payloadStore.clearAll();
        logStore.clear();
        profileStore.clear();
        tailLogStore.clearAll();

        payloadStore.restore(view?.payload ?? []);
        logStore.restore(view?.logs ?? {}, view?.incoming ?? {});
        profileStore.profiles = view?.profiles ?? {};
        profileStore.selectedProfileId = view?.selectedProfileId ?? null;
        searchStore.search = view?.search ?? '';
        colorStore.colors = view?.colors ?? [];

        screenStore.screens = (view?.screens ?? [tab('home')]).map((screen) => ({
            ...screen,
            visible: !inOwnPane(screen.screen_name)
        }));
        if (settingsStore.settings.tail_log_enabled) {
            screenStore.add(tab('logs'));
            window.ipcRenderer.send('tail-log:start', { projectPath: projectKey(path) });
        }
        const screen = view?.screen ?? 'home';
        screenStore.activeScreen(screenStore.get(screen)?.visible ? screen : 'home');

        return messages;
    };

    const heldLogs = (path: string): ProjectView['logs'] => {
        const { logs = {}, incoming = {} } = shelfStore.shelves.get(projectKey(path))?.view ?? {};
        const bucket = { ...logs, ...incoming };
        const seen = new Set(Object.values(bucket).map(({ fp }) => fp));
        for (const content of shelfStore.heldOf(path, 'log_application')) {
            if (content.fp && seen.has(content.fp)) continue;
            seen.add(content.fp);
            logStore._initialize(bucket, content);
        }
        return bucket;
    };

    const heldProfiles = (path: string): Profile[] => [
        ...Object.values(shelfStore.shelves.get(projectKey(path))?.view?.profiles ?? {}),
        ...shelfStore.heldOf(path, 'profiler').map(toProfile)
    ];

    const forget = (path: string): void => {
        if (sameProject(path, shelfStore.shown)) clear();
        shelfStore.drop(path);
    };

    return { show, forget, heldLogs, heldProfiles };
}
