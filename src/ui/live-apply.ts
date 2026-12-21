import { usePayloadStore } from '@ui/stores/payload';
import type { Payload } from '@ui/types/Payload';

export type LiveItem = { type: string; content: any };
type Handler = (content: Payload) => void;
type Clearable = { clear(): void };

const LIMIT = 500;

/**
 * Feeds dumps from a batch into the payload store the way the app's `useDumpDispatch` does, minus what only
 * the app has (pause, screen windows, scrolling). Each caller adds the stores of its own tabs.
 */
export function useLiveApply(extra: { handlers?: Record<string, Handler>; tabs?: Record<string, Clearable[]> } = {}) {
    const payloadStore = usePayloadStore();
    const tabs = extra.tabs ?? {};

    const dump = (content: Payload) => {
        if (!content?.to_screen) return;
        content.rendered = false;
        content.color = content.color || 'gray';
        payloadStore.add(content, undefined, LIMIT);
    };

    const handlers: Record<string, Handler> = {
        label: (content) => payloadStore.updateLabelPayload(content as any),
        context: (content) => payloadStore.updatePayload(content as any, 'context'),
        color: (content) => payloadStore.updateColorPayload(content as any),
        screen: (content) => payloadStore.updateScreenPayload(content as any),
        json_validate: (content) => payloadStore.updateJSONValidatePayload(content as any),
        validate: (content) => payloadStore.updateValidatePayload(content as any),
        time_track: (content) => {
            const label = (content as any).with_label?.label;
            if (payloadStore.payload.some((item: Payload) => item.with_label?.label === label)) {
                payloadStore.updateTimeTrackPayload(content as any);
            } else {
                dump(content);
            }
        },
        // Mirrored from the app after it removed a dump or cleared a screen (or everything).
        removed: (content) => payloadStore.removePayload(content.id),
        cleared: (content) => {
            const { screen, tab } = content as { screen?: string; tab?: string };
            if (screen) return payloadStore.clear(screen);
            if (tab) return tabs[tab]?.forEach((store) => store.clear());
            payloadStore.clearAll();
            Object.values(tabs)
                .flat()
                .forEach((store) => store.clear());
        },
        // `ds()->clear()` is ignored while the app is paused; what the app does arrives as `cleared`.
        clear: () => {},
        // Shown only where a caller has a tab for them.
        queries: () => {},
        log_application: () => {},
        profiler: () => {},
        brain: () => {},
        too_large: () => {},
        ...extra.handlers
    };

    return (item: LiveItem) => {
        if (!item || typeof item.type !== 'string' || typeof item.content !== 'object' || item.content === null) return;
        // JSON turned the app's `date_time` Date into a string; stores call `.getTime()` on it.
        if (typeof item.content.date_time === 'string') item.content.date_time = new Date(item.content.date_time);
        (handlers[item.type] ?? dump)(item.content);
    };
}
