import { nextTick, ref, shallowRef } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { usePayloadStore } from '@ui/stores/payload';
import { useLogStore } from '@/store/logs';
import { useTailLogStore } from '@/store/tail-log';
import { useProfileStore } from '@/store/profile';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useCurrentProject } from '@ui/stores/current-project';
import { useXDebug } from '@/store/xdebug';
import { usePausePayloadStore } from '@/store/pauses';
import { Payload, ScreenPayload } from '@ui/types/Payload';
import type { Environment } from '../../main/storage';
import { deepClone } from '@ui/utils/deep_clone';
import { sameProject } from '@shared/project-path';
import { ipc } from '@/ipc/client';
import { openNewScreenWindow, sendToScreenWindow } from '@/utils/ipc';
import { useProjectShelfStore } from '@/store/project-shelf';

const NON_SCROLLING_SCREENS = ['logs'];

export function useScreenNavigation() {
    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();
    const payloadStore = usePayloadStore();
    const logStore = useLogStore();
    const tailLogStore = useTailLogStore();
    const profileStore = useProfileStore();
    const savedStore = useSavedDumpsStore();
    const currentProjectStore = useCurrentProject();
    const xDebugStore = useXDebug();
    const pausePayloadStore = usePausePayloadStore();
    const shelfStore = useProjectShelfStore();

    const environments = ref<Environment[]>([]);
    const yamlConfig = ref<Record<string, any>>({});
    const xdebugMode = ref(false);

    const inScreenWindow = ref('');
    const payloadScreen = shallowRef<Payload[]>([]);
    const logScreen = ref<any>({});

    const addScreen = (param: ScreenPayload) => {
        param.visible = true;
        param.pinned = false;
        screenStore.add(param);
    };

    const toggleScreen = (value: string): void => {
        if (!value || screenStore.get(value)?.visible === false) return;

        screenStore.activeScreen(value);

        nextTick(() => {
            if (!NON_SCROLLING_SCREENS.includes(screenStore.screen)) {
                document.getElementById(settingsStore.settings.scroll_direction)?.scrollIntoView({ behavior: 'auto' });
            }
        });
    };

    const openScreenWindow = (targetScreen?: string) => {
        const screen = targetScreen ?? screenStore.screen;

        screenStore.hidden(screen);
        screenStore.markDetached(screen);

        openNewScreenWindow(screen, shelfStore.shown, {
            payload: deepClone(payloadStore.get(screen)),
            logs: deepClone(logStore.all),
            profiles: deepClone(profileStore.profiles)
        });

        if (screen === screenStore.screen) toggleScreen(screenStore.getNext(screen)?.screen_name ?? 'home');
    };

    const startTailLog = () => {
        ipc.send('tail-log:start', { projectPath: currentProjectStore.projectInfo?.path });
    };

    const enableTailLog = () => {
        addScreen({ screen_name: 'logs', raise_in: 0, visible: true, pinned: false, new_window: false });
        startTailLog();
    };

    const disableTailLog = () => {
        ipc.send('tail-log:stop');
        tailLogStore.clear();
    };

    const persistEnvironments = () => {
        if (!currentProjectStore.projectInfo) return;
        ipc.send('storage.update', {
            selected: environments.value.map(({ value, selected }) => ({ value, selected })),
            path: currentProjectStore.projectInfo.path
        });
    };

    const closedAt: Record<string, number> = {};
    const recentlyClosed = (screenName?: string) => !!screenName && Date.now() - (closedAt[screenName] ?? 0) < 3000;

    const handleEnvironmentSelected = async (environment: Environment) => {
        delete closedAt[environment.value];
        environment.selected = true;

        if (currentProjectStore.projectInfo) {
            ipc.once('storage.update.reply', () => {
                ipc.send('storage.get-yaml', currentProjectStore.projectInfo.path);
            });
            persistEnvironments();
        }

        addScreen({
            screen_name: environment.value,
            raise_in: 0,
            visible: true,
            pinned: false,
            new_window: false
        });

        await toggleScreen(environment.value);
    };

    const handleRemoveEnvironmentScreen = async (screenName: string) => {
        closedAt[screenName] = Date.now();
        screenStore.remove(screenName);
        payloadStore.clear(screenName);

        switch (screenName) {
            case 'logs':
                logStore.clear();
                break;
            case 'profiler':
                profileStore.clear();
                break;
        }

        const environment = environments.value.find((env) => env.value === screenName);
        if (environment) {
            environment.selected = false;
            persistEnvironments();
        }

        if (screenStore.screen === screenName) {
            const nextScreens = screenStore.allVisible();
            const nextScreen = nextScreens.length > 0 ? nextScreens[0] : { screen_name: 'home' };
            await toggleScreen(nextScreen.screen_name);
        }
    };

    const hasEntries = (screenName: string): boolean => {
        if (screenName === 'logs') return Object.keys(logStore.all).length > 0;
        if (screenName === 'profiler') return Object.keys(profileStore.profiles).length > 0;
        return payloadStore.get(screenName).length > 0;
    };

    const handleAddScreen = (event: Event) => {
        const detail: Environment = (event as CustomEvent).detail;
        const screenName = detail.value;

        if (detail.selected) {
            addScreen({
                screen_name: screenName,
                raise_in: 0,
                visible: true,
                pinned: false,
                new_window: false
            });
        } else if (!hasEntries(screenName)) {
            screenStore.remove(screenName);
        }
    };

    const handleAppScreenWindowEnable = (_: IpcRendererEvent, args: any) => {
        inScreenWindow.value = args.screen;
        payloadScreen.value = args.payload;
        logScreen.value = args.logs;

        setTimeout(() => (document.title = 'LaraDumps - ' + args.screen), 200);
    };

    const handleAppScreenWindowUpdate = (_: IpcRendererEvent, args: any) => {
        if (args.append) {
            payloadScreen.value = [...(payloadScreen.value ?? []), ...args.append].slice(-(args.limit || 500));
            return;
        }
        payloadScreen.value = args.payload;
        logScreen.value = args.logs;
    };

    const handleEnvironmentsRetrieved = (_: IpcRendererEvent, envs: Environment[]) => {
        if (!envs) return;
        environments.value = envs.map((env) => ({ ...env }));
    };

    const handleYamlRetrieved = (_: IpcRendererEvent, data: Record<string, any>) => {
        yamlConfig.value = data || {};
    };

    const handleYamlSectionUpdated = (
        _: IpcRendererEvent,
        { values, data, error }: { section: string; values: any; data?: Record<string, any>; error?: string }
    ) => {
        if (error) {
            console.error('Error updating YAML section:', error);
            return;
        }
        if (values && data) {
            yamlConfig.value = data;
        }
    };

    const handleXdebugConnected = () => {
        xdebugMode.value = true;
    };

    const handleXdebugDisconnected = () => {
        if (xDebugStore.current) {
            xDebugStore.current.project_path = '';
        }
        xdebugMode.value = false;
    };

    const handleSavedDumpsRemove = (_: IpcRendererEvent, args: { id: string }) => {
        const { id } = args || {};
        if (!id || pausePayloadStore.is_paused) return;

        savedStore.remove(id);
        ipc.send('send-screen-window-update', { screen: 'saved', payload: deepClone(savedStore.all) });
    };

    const handleScreenDumpsRemove = (_: IpcRendererEvent, args: { id: string }) => {
        const holder = shelfStore.holderOf(args?.id);
        if (holder) {
            const screen = shelfStore.remove(holder, args.id);
            if (screen) sendToScreenWindow(screen, holder, { payload: deepClone(shelfStore.dumpsOn(holder, screen)) });
            return;
        }

        const screen = payloadStore.payload.find((item: Payload) => item.id === args?.id)?.to_screen?.screen_name;
        if (!screen) return;
        payloadStore.removePayload(args.id);
        sendToScreenWindow(screen, shelfStore.shown, { payload: deepClone(payloadStore.get(screen)) });
    };

    const handleScreenWindowClosed = (
        _: IpcRendererEvent,
        { screen, project }: { screen: string; project: string }
    ) => {
        screenStore.unmarkDetached(screen, project);
        if (!project || sameProject(project, shelfStore.shown)) screenStore.show(screen);
    };

    const handleTailEntries = (_: IpcRendererEvent, batch: any[]) => tailLogStore.addBatch(batch);
    const handleTailReset = () => tailLogStore.clear();
    const handleTailMeta = (_: IpcRendererEvent, meta: { filePath?: string }) => tailLogStore.setMeta(meta);
    const handleTailError = (_: IpcRendererEvent, error: string) => tailLogStore.setError(error);
    const handleTailFilePicked = (_: IpcRendererEvent, { filePath }: { filePath: string }) => {
        tailLogStore.setMeta({ filePath });
        ipc.send('tail-log:start', { filePath, projectPath: currentProjectStore.projectInfo?.path });
    };

    return {
        // view state
        environments,
        yamlConfig,
        xdebugMode,
        inScreenWindow,
        payloadScreen,
        logScreen,
        // navigation
        addScreen,
        toggleScreen,
        openScreenWindow,
        // environments
        handleEnvironmentSelected,
        handleRemoveEnvironmentScreen,
        recentlyClosed,
        handleAddScreen,
        // tail log
        startTailLog,
        enableTailLog,
        disableTailLog,
        // ipc receive handlers
        handleAppScreenWindowEnable,
        handleAppScreenWindowUpdate,
        handleEnvironmentsRetrieved,
        handleYamlRetrieved,
        handleYamlSectionUpdated,
        handleXdebugConnected,
        handleXdebugDisconnected,
        handleSavedDumpsRemove,
        handleScreenDumpsRemove,
        handleScreenWindowClosed,
        handleTailEntries,
        handleTailReset,
        handleTailMeta,
        handleTailError,
        handleTailFilePicked
    };
}

export type ScreenNavigation = ReturnType<typeof useScreenNavigation>;
