import { ref, watch, type Ref } from 'vue';

export const STORAGE_KEY = 'laradumps.lens';
export const MUTE_COOKIE = 'laradumps_lens_mute';
export const PANEL_WIDTH = 256;
export const BAR_HEIGHT = 36;

export interface LensStoredState {
    open: boolean;
    tab: string;
    height: number;
    pinned: boolean;
    collapsed: boolean;
    panelOpen: boolean;
    panelWidth: number;
    scope: string;
}

export function parseStoredState(raw: string | null): Record<string, any> | null {
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export function serializeStoredState(state: LensStoredState): string {
    return JSON.stringify(state);
}

export function clampPanelWidth(width: number, viewportWidth: number): number {
    return Math.max(200, Math.min(width, Math.max(200, viewportWidth * 0.5)));
}

export function clampInitialDrawerHeight(savedHeight: unknown, viewportHeight: number, barHeight = BAR_HEIGHT): number {
    if (typeof savedHeight === 'number' && savedHeight >= barHeight && savedHeight <= viewportHeight * 0.85) {
        return savedHeight;
    }
    return 340;
}

export function parseMutedTabs(cookieHeader: string, validTabs: Record<string, string>): Set<string> {
    const raw =
        cookieHeader
            .split('; ')
            .find((c) => c.startsWith(`${MUTE_COOKIE}=`))
            ?.slice(MUTE_COOKIE.length + 1) ?? '';
    return new Set(
        decodeURIComponent(raw)
            .split(',')
            .filter((tab) => tab in validTabs)
    );
}

export function buildMutedCookie(tabs: Iterable<string>): string {
    const value = encodeURIComponent([...tabs].join(','));
    return value
        ? `${MUTE_COOKIE}=${value}; path=/; SameSite=Lax; max-age=31536000`
        : `${MUTE_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
}

export function readStoredState(): Record<string, any> | null {
    try {
        return parseStoredState(localStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
}

export function clampPanel(width: number): number {
    return clampPanelWidth(width, window.innerWidth);
}

export function useLensPersistence(opts: {
    inTab: boolean;
    activeTab: Ref<string>;
    drawerHeight: Ref<number>;
    pinned: Ref<boolean>;
    collapsed: Ref<boolean>;
    panelOpen: Ref<boolean>;
    panelWidth: Ref<number>;
    requestScope: Ref<string>;
    validTabs: Record<string, string>;
}) {
    const mutedTabs = ref(parseMutedTabs(document.cookie, opts.validTabs));

    const toggleMute = (tab: string) => {
        const next = new Set(mutedTabs.value);
        if (!next.delete(tab)) next.add(tab);
        mutedTabs.value = next;
        document.cookie = buildMutedCookie(next);
    };

    const saveState = () => {
        if (opts.inTab) return;
        try {
            localStorage.setItem(
                STORAGE_KEY,
                serializeStoredState({
                    open: true,
                    tab: opts.activeTab.value,
                    height: opts.drawerHeight.value,
                    pinned: opts.pinned.value,
                    collapsed: opts.collapsed.value,
                    panelOpen: opts.panelOpen.value,
                    panelWidth: opts.panelWidth.value,
                    scope: opts.requestScope.value
                })
            );
        } catch {}
    };

    watch([opts.activeTab, opts.drawerHeight, opts.pinned, opts.collapsed, opts.panelOpen, opts.requestScope], () => {
        saveState();
    });

    return {
        mutedTabs,
        toggleMute,
        saveState
    };
}
