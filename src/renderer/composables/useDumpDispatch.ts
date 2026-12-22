import { ref } from 'vue';
import { nextTick } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { usePayloadStore } from '@ui/stores/payload';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useLogStore } from '@/store/logs';
import { useProfileStore } from '@/store/profile';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSplitPanesStore } from '@/store/split-panes';
import { useToastStore } from '@ui/stores/toast';
import { useOnboardingStore } from '@/store/onboarding';
import {
    usePausePayloadStore,
    usePauseLogsStore,
    usePauseProfileStore
} from '@/store/pauses';
import { Payload } from '@ui/types/Payload';
import { deepClone } from '@ui/utils/deep_clone';
import { slimPayload } from '@ui/utils/slimPayload';
import { checkApplicationPath, sendToScreenWindow, openNewScreenWindow } from '@/utils/ipc';
import { ipc } from '@/ipc/client';
import { useClearAll } from '@/composables/useClearAll';
import type { ScreenNavigation } from '@/composables/useScreenNavigation';

type IpcHandler = (event: IpcRendererEvent, ...args: any[]) => void;

const NON_SCROLLING_SCREENS = ['logs'];

const EDGE_PX = 80;

const isNearEdge = (anchor: HTMLElement, direction: string): boolean => {
    let el = anchor.parentElement;
    while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))) {
        el = el.parentElement;
    }
    if (!el) return true;

    return direction === 'bottom' ? el.scrollHeight - el.clientHeight - el.scrollTop < EDGE_PX : el.scrollTop < EDGE_PX;
};

/**
 * Dump/payload domain: the `dispatch` pipeline, pause gating, badge/limit rules,
 * screen-window fan-out and every content channel handler. Depends on screen
 * navigation only for adding/toggling screens.
 */
export function useDumpDispatch(nav: ScreenNavigation) {
    const payloadStore = usePayloadStore();
    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();
    const logStore = useLogStore();
    const profileStore = useProfileStore();
    const currentProjectStore = useCurrentProject();
    const splitPanesStore = useSplitPanesStore();
    const toastStore = useToastStore();
    const onboarding = useOnboardingStore();
    const pausePayloadStore = usePausePayloadStore();
    const pauseLogsStore = usePauseLogsStore();
    const pauseProfileStore = usePauseProfileStore();

    const applicationPath = ref('');
    const { clearScreens } = useClearAll();

    const maximizeApp = (autoInvokeApp: string | boolean): void => {
        autoInvokeApp && ipc.send('main:show');
    };

    const dispatch = (content: any): void => {
        if (pausePayloadStore.is_paused || nav.recentlyClosed(content.to_screen?.screen_name)) return;

        content.rendered = false;

        checkApplicationPath(content, applicationPath);

        if (!content.hasOwnProperty('to_screen')) {
            toastStore.show('Received a malformed payload. Please update the app and laradumps-core.', 'error');
            return;
        }

        if (onboarding.intercept(content)) return;

        if (content.to_screen && typeof content.to_screen.screen_name == 'string') {
            nav.addScreen(content.to_screen);
        }

        if (settingsStore.settings.show_badge_count) {
            content.show_badge_count = true;
        }

        slimPayload(content);
        content.color = content.color || 'gray';
        content.projectInfo = currentProjectStore.projectInfo;

        const limit = settingsStore.settings.limit_dumps || 500;
        const merged = payloadStore.add(content, screenStore.screen, limit);

        maximizeApp(content.auto_invoke_app);

        const targetScreen = content.to_screen?.screen_name;
        if (targetScreen && !merged) {
            const newWindow = content.to_screen.new_window;

            if (newWindow) {
                openNewScreenWindow(screenStore, targetScreen, { payload: deepClone(payloadStore.get(targetScreen)) });
            } else if (screenStore.hasDetachedWindow(targetScreen)) {
                sendToScreenWindow(targetScreen, { append: deepClone([content]), limit });
            }
        }

        if (splitPanesStore.splitConfig?.active) {
            const paneAScreen = screenStore.screen;
            const targetScreen = content.to_screen.screen_name;

            nextTick(() => {
                nav.toggleScreen(targetScreen, false);
                setTimeout(() => nav.toggleScreen(paneAScreen, true), 100);
            });

            return;
        }

        if (
            content.to_screen?.screen_name === screenStore.screen &&
            !NON_SCROLLING_SCREENS.includes(screenStore.screen)
        ) {
            const direction = settingsStore.settings.scroll_direction;
            const anchor = document.getElementById(direction);

            if (!anchor || isNearEdge(anchor, direction)) {
                nextTick(() => document.getElementById(direction)?.scrollIntoView({ behavior: 'auto' }));
            }
        }
    };

    // One shape for the store-backed screen channels (logs/profiler):
    // pause-guard, apply to the store, then fan the fresh snapshot out to any
    // detached window.
    const makeScreenHandler = (opts: {
        paused: () => boolean;
        apply: (content: Payload) => void;
        snapshot: () => any;
        key: 'logs' | 'profiles';
    }): IpcHandler => {
        return (_e, { content }: { content: Payload }) => {
            if (opts.paused() || nav.recentlyClosed(content.to_screen?.screen_name)) return;
            checkApplicationPath(content, applicationPath);
            opts.apply(content);

            if (!content.to_screen) return;

            const targetScreen = content.to_screen.screen_name;
            const newWindow = content.to_screen.new_window;

            if (!newWindow && !screenStore.hasDetachedWindow(targetScreen)) return;

            const data = { payload: {}, [opts.key]: deepClone(opts.snapshot()) };
            if (newWindow) {
                openNewScreenWindow(screenStore, targetScreen, data);
            } else {
                sendToScreenWindow(targetScreen, data);
            }
        };
    };

    const passthroughHandler: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);
    const handleDump: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);
    const handleXdebug: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);

    const handleLogApplication = makeScreenHandler({
        paused: () => pausePayloadStore.is_paused || pauseLogsStore.is_paused,
        apply: (content) => logStore.add(content),
        snapshot: () => logStore.logs,
        key: 'logs'
    });

    const handleProfile = makeScreenHandler({
        paused: () => pausePayloadStore.is_paused || pauseProfileStore.is_paused,
        apply: (content) => {
            profileStore.addProfile(content);
            if (content.to_screen) nav.addScreen(content.to_screen);
        },
        snapshot: () => profileStore.profiles,
        key: 'profiles'
    });

    // `ds()->clear()`: the code already decided, so no question.
    // A remote project still asks: its code should not empty a local list.
    const handleClear: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        if (content.origin) window.dispatchEvent(new Event('ld-clear-all'));
        else clearScreens();
    };

    const handleLabel: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updateLabelPayload(content);
    };

    const handleContext: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updatePayload(content, 'context');
    };

    const handleColor: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updateColorPayload(content);
    };

    const handleScreen: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updateScreenPayload(content);
        payloadStore.showScreen(screenStore.screen);
        const screen = content.to_screen;
        nav.addScreen(screen);

        if (screenStore.get(screen.screen_name)?.pinned) {
            nav.toggleScreen(screen.screen_name, true);
        }

        if (screen.raise_in > 0) {
            setTimeout(() => nav.toggleScreen(screen.screen_name, true), screen.raise_in * 1000);
        }
    };

    const handleJsonValidate: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updateJSONValidatePayload(content);
    };

    const handleValidate: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;
        payloadStore.updateValidatePayload(content);
    };

    const handleTimeTrack: IpcHandler = (_e, { content }: { content: Payload }) => {
        if (pausePayloadStore.is_paused) return;

        const exist = payloadStore.payload.filter(
            (globalPayload: Payload) => globalPayload.with_label?.label === content.with_label?.label
        );

        if (exist.length === 0) {
            dispatch(content);
            return;
        }

        payloadStore.updateTimeTrackPayload(content);
    };

    // Channel → handler map, consumed both to register and to tear down, so the
    // two directions can never drift apart.
    const DUMP_HANDLERS: Record<string, IpcHandler> = {
        html: passthroughHandler,
        mailable: passthroughHandler,
        table: passthroughHandler,
        model: passthroughHandler,
        json: passthroughHandler,
        query: passthroughHandler,
        jobs: passthroughHandler,
        mail: passthroughHandler,
        queries: passthroughHandler,
        brain: passthroughHandler,
        http: passthroughHandler,
        clear: handleClear,
        label: handleLabel,
        context: handleContext,
        log_application: handleLogApplication,
        color: handleColor,
        screen: handleScreen,
        json_validate: handleJsonValidate,
        validate: handleValidate,
        dump_group: handleDump,
        time_track: handleTimeTrack,
        pause: passthroughHandler,
        profiler: handleProfile,
        'tail-log:entries': nav.handleTailEntries,
        'tail-log:reset': nav.handleTailReset,
        'tail-log:meta': nav.handleTailMeta,
        'tail-log:error': nav.handleTailError,
        'tail-log:file-picked': nav.handleTailFilePicked
    };

    return {
        applicationPath,
        dispatch,
        handleDump,
        handleXdebug,
        DUMP_HANDLERS,
        // kept for direct wiring / testing
        handleLogApplication,
        handleProfile
    };
}
