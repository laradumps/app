import { useColorStore } from '@ui/stores/colors';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { usePayloadStore } from '@ui/stores/payload';
import { useLogStore } from '@/store/logs';
import { useScreenStore } from '@/store/screen';
import { useProfileStore } from '@/store/profile';
import { useTailLogStore } from '@/store/tail-log';
import { useMcpStore } from '@/store/mcp';
import { useSettingsStore } from '@ui/stores/settings';
import { useCurrentProject } from '@ui/stores/current-project';
import { useProjectShelfStore } from '@/store/project-shelf';
import { sendToScreenWindow } from '@/utils/ipc';
import {
    usePausePayloadStore,
    usePauseLogsStore,
    usePauseProfileStore
} from '@/store/pauses';

export function useClearAll() {
    const colorStore = useColorStore();
    const globalSearchStore = useGlobalSearchStore();
    const payloadStore = usePayloadStore();
    const logStore = useLogStore();
    const screenStore = useScreenStore();
    const profileStore = useProfileStore();
    const tailLogStore = useTailLogStore();
    const mcpStore = useMcpStore();
    const settingsStore = useSettingsStore();
    const currentProjectStore = useCurrentProject();
    const pausePayloadStore = usePausePayloadStore();
    const pauseLogsStore = usePauseLogsStore();
    const pauseProfileStore = usePauseProfileStore();

    const emptyWindows = (project = useProjectShelfStore().shown): void => {
        for (const screen of screenStore.detachedOf(project)) {
            sendToScreenWindow(screen, project, { payload: [], logs: {} });
        }
    };

    const dropDumps = (): void => {
        payloadStore.clearAll();
        colorStore.clear();
        window.ipcRenderer.send('badge-icon.increment', { reset: true });
    };

    const clearDumps = (): void => {
        const project = useProjectShelfStore().shown;
        for (const screen of screenStore.detachedOf(project)) {
            if (screen !== 'logs') sendToScreenWindow(screen, project, { payload: [] });
        }
        dropDumps();
    };

    const clearScreens = (): void => {
        emptyWindows();
        dropDumps();
        // store
        globalSearchStore.clear();
        logStore.clear();
        profileStore.clear();
        tailLogStore.clear();
        mcpStore.clearLogs();

        // pause
        pausePayloadStore.setPause(false);
        pauseLogsStore.setPause(false);
        pauseProfileStore.setPause(false);

        screenStore.add({
            screen_name: 'home',
            raise_in: 0,
            visible: true,
            pinned: false,
            new_window: false
        });
    };

    const clear = (): void => {
        clearScreens();
        tailLogStore.clearAll();

        if (settingsStore.settings.tail_log_enabled) {
            screenStore.add({
                screen_name: 'logs',
                raise_in: 0,
                visible: true,
                pinned: false,
                new_window: false
            });

            window.ipcRenderer.send('tail-log:start', {
                projectPath: currentProjectStore.projectInfo?.path
            });
        }

        window.ipcRenderer.send('storage.get');
    };

    return {
        clear,
        clearDumps,
        clearScreens,
        emptyWindows
    };
}
