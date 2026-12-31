import { markRaw, toRaw } from 'vue';
import { useColorStore } from '@ui/stores/colors';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';
import { projectKey, sameProject } from '@shared/project-path';
import { repeatLog, useLogStore } from '@/store/logs';
import { toProfile, useProfileStore, type Profile } from '@/store/profile';
import { useProjectShelfStore, type HeldMessage, type ProjectView } from '@/store/project-shelf';
import { useScreenStore, type Screen } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { useTailLogStore } from '@/store/tail-log';
import { usePausePayloadStore } from '@/store/pauses';
import { useClearAll } from '@/composables/useClearAll';
import { restoreActivity, savedActivity } from '@/utils/projectActivity';
import { pack, unpack } from '@/utils/session';

const tab = (screen_name: string): Screen => ({
    screen_name,
    raise_in: 0,
    visible: true,
    pinned: false,
    new_window: false
});

const rawValues = <T extends object>(items: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(items).map(([id, item]) => [id, markRaw(item)]));

const rawView = (view: ProjectView): ProjectView => ({
    ...view,
    payload: view.payload.map((dump) => markRaw(dump)),
    logs: rawValues(view.logs),
    incoming: rawValues(view.incoming)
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
    const pauseStore = usePausePayloadStore();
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

    const fill = (view: ProjectView | null) => {
        payloadStore.restore(view?.payload ?? []);
        logStore.restore(view?.logs ?? {}, view?.incoming ?? {});
        profileStore.profiles = view?.profiles ?? {};
        profileStore.selectedProfileId = view?.selectedProfileId ?? null;
        searchStore.search = view?.search ?? '';
        colorStore.colors = view?.colors ?? [];
    };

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

        fill(view);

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
        const idOf = new Map(Object.values(bucket).map(({ fp, log_id }) => [fp, log_id]));
        for (const content of shelfStore.heldOf(path, 'log_application')) {
            const previous = content.fp && bucket[idOf.get(content.fp) ?? ''];
            if (previous) {
                bucket[previous.log_id] = repeatLog(previous, content);
                continue;
            }
            idOf.set(content.fp, `log_${content.log_application?.context[1]}`);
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

    const keepSession = () => {
        const { shown, settled, unseen, senders, opened, shelves } = shelfStore;
        const { detached } = screenStore;
        try {
            window.__ldIpc?.sendSync(
                'session.keep',
                pack({
                    shelf: { shown, settled, unseen, senders, opened },
                    shelves: [...shelves],
                    view: currentView(),
                    detached,
                    paused: pauseStore.is_paused,
                    activity: savedActivity()
                })
            );
        } catch (error) {
            console.error('Error keeping the session:', error);
        }
    };

    const restoreSession = () => {
        const kept = window.__ldIpc?.sendSync('session.take');
        if (!kept) return;
        const { shelf, shelves, view, detached, paused, activity } = unpack(kept);

        Object.assign(shelfStore, shelf);
        for (const [path, held] of shelves) {
            for (const { content } of held.messages) markRaw(content);
            shelfStore.shelves.set(path, { messages: held.messages, view: held.view && rawView(held.view) });
        }
        fill(rawView(view));
        screenStore.screens = view.screens;
        screenStore.detached = detached;
        screenStore.activeScreen(view.screen);
        pauseStore.setPause(paused);
        restoreActivity(activity);
    };

    return { show, forget, heldLogs, heldProfiles, keepSession, restoreSession };
}
