import { nextTick, ref, watch } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { usePayloadStore } from '@ui/stores/payload';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useLogStore } from '@/store/logs';
import { useProfileStore } from '@/store/profile';
import { useCurrentProject } from '@ui/stores/current-project';
import { useToastStore } from '@ui/stores/toast';
import { useOnboardingStore } from '@/store/onboarding';
import { EDITS, NOT_DUMPS, useProjectShelfStore, type HeldMessage } from '@/store/project-shelf';
import { usePausePayloadStore, usePauseLogsStore, usePauseProfileStore } from '@/store/pauses';
import { Payload } from '@ui/types/Payload';
import { deepClone } from '@ui/utils/deep_clone';
import { slimPayload } from '@ui/utils/slimPayload';
import { checkApplicationPath, sendToScreenWindow, openNewScreenWindow } from '@/utils/ipc';
import { ipc } from '@/ipc/client';
import { projectKey } from '@shared/project-path';
import { recordEntry } from '@/utils/projectActivity';
import { useClearAll } from '@/composables/useClearAll';
import { useProjectShelf } from '@/composables/useProjectShelf';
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
    const toastStore = useToastStore();
    const onboarding = useOnboardingStore();
    const pausePayloadStore = usePausePayloadStore();
    const pauseLogsStore = usePauseLogsStore();
    const pauseProfileStore = usePauseProfileStore();

    const shelfStore = useProjectShelfStore();
    const { show, heldLogs } = useProjectShelf();

    const applicationPath = ref('');
    const { clearScreens, emptyWindows } = useClearAll();

    let replaying = false;
    const recentlyClosed = (screenName?: string) => !replaying && nav.recentlyClosed(screenName);

    const maximizeApp = (autoInvokeApp?: string | boolean): void => {
        autoInvokeApp && !replaying && ipc.send('main:show');
    };

    const dispatch = (content: any): void => {
        if (pausePayloadStore.is_paused || recentlyClosed(content.to_screen?.screen_name)) return;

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

        const limit = settingsStore.settings.limit_dumps || 500;
        const merged = payloadStore.add(content, screenStore.screen, limit);

        maximizeApp(content.auto_invoke_app);

        const targetScreen = content.to_screen?.screen_name;
        if (targetScreen && !merged && !replaying) {
            const newWindow = content.to_screen.new_window;

            if (newWindow) {
                screenStore.hidden(targetScreen);
                screenStore.markDetached(targetScreen);
                openNewScreenWindow(targetScreen, shelfStore.shown, {
                    payload: deepClone(payloadStore.get(targetScreen))
                });
            } else if (screenStore.hasDetachedWindow(targetScreen)) {
                sendToScreenWindow(targetScreen, shelfStore.shown, { append: deepClone([content]), limit });
            }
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
            if (opts.paused() || recentlyClosed(content.to_screen?.screen_name)) return;
            checkApplicationPath(content, applicationPath);
            opts.apply(content);

            if (!content.to_screen || replaying) return;

            const targetScreen = content.to_screen.screen_name;
            const newWindow = content.to_screen.new_window;

            if (!newWindow && !screenStore.hasDetachedWindow(targetScreen)) return;

            const data = { payload: {}, [opts.key]: deepClone(opts.snapshot()) };
            if (newWindow) {
                screenStore.hidden(targetScreen);
                screenStore.markDetached(targetScreen);
                openNewScreenWindow(targetScreen, shelfStore.shown, data);
            } else {
                sendToScreenWindow(targetScreen, shelfStore.shown, data);
            }
        };
    };

    const passthroughHandler: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);
    const handleDump: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);
    const handleXdebug: IpcHandler = (_e, { content }: { content: Payload }) => dispatch(content);

    const handleLogApplication = makeScreenHandler({
        paused: () => pausePayloadStore.is_paused || pauseLogsStore.is_paused,
        apply: (content) => logStore.add(content),
        snapshot: () => logStore.all,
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
        if (replaying) return;

        if (screenStore.get(screen.screen_name)?.pinned) {
            nav.toggleScreen(screen.screen_name);
        }

        if (screen.raise_in > 0) {
            setTimeout(() => nav.toggleScreen(screen.screen_name), screen.raise_in * 1000);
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
    const CONTENT_HANDLERS: Record<string, IpcHandler> = {
        dump: handleDump,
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
        trace: passthroughHandler,
        profiler: handleProfile
    };

    const isPaused = (channel: string): boolean =>
        pausePayloadStore.is_paused ||
        (channel === 'log_application' && pauseLogsStore.is_paused) ||
        (channel === 'profiler' && pauseProfileStore.is_paused);

    const heldWindowUpdate = (path: string, channel: string, content: Payload, limit: number): (() => void) => {
        const screen = content.to_screen?.screen_name;
        const opens = Boolean(content.to_screen?.new_window);
        const isLog = channel === 'log_application';
        if (channel === 'clear') return () => emptyWindows(path);
        if (!screen || (NOT_DUMPS.includes(channel) && !isLog)) return () => {};
        if (!opens && !screenStore.hasDetachedWindow(screen, path)) return () => {};

        if (isLog) return () => sendToScreenWindow(screen, path, { payload: [], logs: deepClone(heldLogs(path)) });
        if (opens) {
            return () => {
                screenStore.markDetached(screen, path);
                openNewScreenWindow(screen, path, { payload: deepClone(shelfStore.dumpsOn(path, screen)) });
            };
        }
        const repeated = content.fp && shelfStore.dumpsOn(path, screen).some(({ fp }) => fp === content.fp);
        return () => {
            if (!repeated) sendToScreenWindow(screen, path, { append: deepClone([content]), limit });
        };
    };

    const forShownProject =
        (channel: string, handler: IpcHandler): IpcHandler =>
        (event, message: { content: Payload }) => {
            const { content } = message;
            if (channel !== 'clear' && !EDITS.includes(channel) && !isPaused(channel)) {
                const screen = channel === 'log_application' ? 'logs' : (content.to_screen?.screen_name ?? channel);
                recordEntry(content.application_path || shelfStore.shown, screen);
            }
            if (shelfStore.owns(content)) return handler(event, message);
            if (isPaused(channel)) return;

            const follow = !shelfStore.settled;
            shelfStore.settled = true;
            const limit = settingsStore.settings.limit_dumps || 500;
            const path = projectKey(content.application_path);
            const updateWindow = heldWindowUpdate(path, channel, content, limit);
            const isNew = shelfStore.hold(channel, slimPayload(content), limit);
            updateWindow();
            if (isNew || follow) {
                ipc.send('storage.check', { applicationPath: content.application_path, received: !follow });
            }
            maximizeApp(content.auto_invoke_app);
        };

    const replay = (messages: HeldMessage[]): void => {
        if (!messages.length) return;
        const pauses = [pausePayloadStore, pauseLogsStore, pauseProfileStore];
        const paused = pauses.map((store) => store.is_paused);
        pauses.forEach((store) => store.setPause(false));
        replaying = true;
        for (const { channel, content } of messages) {
            try {
                CONTENT_HANDLERS[channel]({} as IpcRendererEvent, { content });
            } catch (error) {
                console.error(error);
            }
        }
        replaying = false;
        screenStore.screens
            .filter((screen) => screen.visible && screenStore.hasDetachedWindow(screen.screen_name))
            .forEach((screen) => screenStore.hidden(screen.screen_name));
        pauses.forEach((store, index) => store.setPause(paused[index]));
    };

    watch(
        () => currentProjectStore.projectInfo?.path,
        (path) => path && replay(show(path))
    );

    const DUMP_HANDLERS: Record<string, IpcHandler> = {
        ...Object.fromEntries(
            Object.entries(CONTENT_HANDLERS).map(([channel, handler]) => [channel, forShownProject(channel, handler)])
        ),
        'tail-log:entries': nav.handleTailEntries,
        'tail-log:reset': nav.handleTailReset,
        'tail-log:meta': nav.handleTailMeta,
        'tail-log:error': nav.handleTailError,
        'tail-log:file-picked': nav.handleTailFilePicked
    };

    return {
        applicationPath,
        dispatch,
        handleXdebug,
        DUMP_HANDLERS,
        // kept for direct wiring / testing
        handleLogApplication,
        handleProfile
    };
}
