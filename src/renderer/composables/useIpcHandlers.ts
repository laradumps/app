import { computed, watch } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useSplitPanesStore } from '@/store/split-panes';
import { useCurrentProject } from '@ui/stores/current-project';
import { useXDebug } from '@/store/xdebug';
import { usePayloadStore } from '@ui/stores/payload';
import { ipc } from '@/ipc/client';
import type { IpcReceiveChannel } from '@/types/ipc';
import { useScreenNavigation } from '@/composables/useScreenNavigation';
import { useDumpDispatch } from '@/composables/useDumpDispatch';
import { useProjectShelfStore } from '@/store/project-shelf';
import { useProjectShelf } from '@/composables/useProjectShelf';
import { useDumpSelection } from '@ui/composables/useDumpSelection';
import { createFrameQueue } from '@/utils/frameQueue';

type IpcHandler = (event: IpcRendererEvent, ...args: any[]) => void;

const DRAIN_GC_BYTES = 64 * 1024 * 1024;

const HOME_SCREEN = { screen_name: 'home', raise_in: 0, visible: true, pinned: false, new_window: false };

export function useIpcHandlers() {
    const nav = useScreenNavigation();
    const dumps = useDumpDispatch(nav);

    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();
    const splitPanesStore = useSplitPanesStore();
    const currentProjectStore = useCurrentProject();
    const xDebugStore = useXDebug();
    const payloadStore = usePayloadStore();
    const shelfStore = useProjectShelfStore();

    const handleAppVersionReply = (_: IpcRendererEvent, arg: { version: string }) => {
        document.title = 'LaraDumps - ' + `v${arg.version}`;
    };

    const dumpsBagFiltered = computed(() => payloadStore.dumpsBagFiltered);

    let heapAfterGc = 0;
    const collectGarbage = () => {
        const memory = (performance as any).memory;
        const gc = (window as any).gc;
        if (!memory || !gc || memory.usedJSHeapSize - heapAfterGc < DRAIN_GC_BYTES) return;
        gc();
        heapAfterGc = memory.usedJSHeapSize;
    };

    const frameQueue = createFrameQueue(collectGarbage);
    const DUMP_HANDLERS: Record<string, IpcHandler> = Object.fromEntries(
        Object.entries(dumps.DUMP_HANDLERS).map(([channel, handler]) => [channel, frameQueue.wrap(handler)])
    );

    const { selectedId } = useDumpSelection();
    const { keepSession, restoreSession } = useProjectShelf();
    const isMainWindow = new URLSearchParams(window.location.search).get('screen') === 'default';
    const onLeave = () => {
        frameQueue.flush();
        keepSession();
    };

    const revealDump = (_event: IpcRendererEvent, target: { id?: unknown; screen?: unknown }) => {
        if (typeof target?.id !== 'string') return;
        const id = target.id;
        const reveal = () => {
            if (typeof target.screen === 'string' && !nav.inScreenWindow.value) nav.toggleScreen(target.screen);
            setTimeout(() => {
                selectedId.value = id;
                document.getElementById(id)?.scrollIntoView({ block: 'center' });
            }, 50);
        };

        const holder = shelfStore.holderOf(id);
        if (!holder) return reveal();
        const stop = watch(
            () => shelfStore.shown,
            (path) => {
                stop();
                if (path === holder) reveal();
            },
            { flush: 'post' }
        );
        window.dispatchEvent(new CustomEvent('ld-open-project', { detail: holder }));
    };

    const APP_HANDLERS: Record<string, IpcHandler> = {
        'tray:reveal-dump': revealDump,
        'main:app-version.reply': handleAppVersionReply,
        'app:screen-window-enable': nav.handleAppScreenWindowEnable,
        'app:screen-window-update': nav.handleAppScreenWindowUpdate,
        'screen-window:closed': nav.handleScreenWindowClosed,
        'xdebug-connected': nav.handleXdebugConnected,
        'xdebug-disconnected': nav.handleXdebugDisconnected,
        xdebug: dumps.handleXdebug,
        'saved-dumps:remove': nav.handleSavedDumpsRemove,
        'screen-dumps:remove': nav.handleScreenDumpsRemove,
        'storage.get-environments.reply': nav.handleEnvironmentsRetrieved,
        'storage.get-yaml.reply': nav.handleYamlRetrieved,
        'storage.update-section.reply': nav.handleYamlSectionUpdated
    };

    const bind = (map: Record<string, IpcHandler>, on: boolean) =>
        Object.entries(map).forEach(([channel, handler]) =>
            (on ? ipc.on : ipc.off)(channel as IpcReceiveChannel, handler)
        );

    const registerListeners = () => {
        if (xDebugStore.current) {
            nav.xdebugMode.value = typeof xDebugStore.current.project_path !== 'undefined';
        }

        if (isMainWindow) {
            restoreSession();
            window.addEventListener('pagehide', onLeave);
        }
        nav.addScreen({ ...HOME_SCREEN });

        bind(APP_HANDLERS, true);
        bind(DUMP_HANDLERS, true);
        document.addEventListener('visibilitychange', frameQueue.flush);

        ipc.send('main:app-version');
        ipc.send('storage.get');

        nav.toggleScreen(screenStore.screen);

        if (settingsStore.settings.split_pane_screen) {
            splitPanesStore.setSplit(
                settingsStore.settings.split_pane_screen,
                settingsStore.settings.split_pane_orientation ?? 'vertical'
            );
        }

        window.addEventListener('add-screen', nav.handleAddScreen);

        if (currentProjectStore.projectInfo) {
            ipc.send('storage.get-environments', currentProjectStore.projectInfo.path);
            ipc.send('storage.get-yaml', currentProjectStore.projectInfo.path);
        }

        if (settingsStore.settings.tail_log_enabled) {
            nav.enableTailLog();
        }

        ipc.send('renderer:ready');
    };

    const clearListeners = () => {
        bind(APP_HANDLERS, false);
        bind(DUMP_HANDLERS, false);
        document.removeEventListener('visibilitychange', frameQueue.flush);
        window.removeEventListener('add-screen', nav.handleAddScreen);
        window.removeEventListener('pagehide', onLeave);
    };

    return {
        environments: nav.environments,
        yamlConfig: nav.yamlConfig,
        xdebugMode: nav.xdebugMode,
        inScreenWindow: nav.inScreenWindow,
        payloadScreen: nav.payloadScreen,
        logScreen: nav.logScreen,
        dumpsBagFiltered,
        // navigation actions
        toggleScreen: nav.toggleScreen,
        openScreenWindow: nav.openScreenWindow,
        handleEnvironmentSelected: nav.handleEnvironmentSelected,
        handleRemoveEnvironmentScreen: nav.handleRemoveEnvironmentScreen,
        enableTailLog: nav.enableTailLog,
        disableTailLog: nav.disableTailLog,
        // lifecycle
        registerListeners,
        clearListeners
    };
}
