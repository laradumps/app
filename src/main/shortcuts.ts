import type { Shortcut, Shortcuts } from '../shared/settings/types';

export interface ShortcutListItem {
    shortcut: string;
    keys: string;
}

export interface ShortcutUpdatePayload {
    key?: string;
    shortcut?: string;
    label?: string;
    originalValue?: string;
    keys?: string;
}

const DEFAULT_SHORTCUT_LABELS: Record<keyof Shortcuts, string> = {
    always_on_top: 'settings.shortcut.alwaysOnTop',
    clear_all: 'settings.shortcut.clear',
    clear_screen: 'settings.shortcut.clearScreen',
    global_search: 'settings.shortcut.globalSearch'
};

export function buildShortcutList(shortcuts: Shortcuts): ShortcutListItem[] {
    return Object.entries(shortcuts).map(([key, entry]) => ({
        shortcut: 'ds_shortcut_' + key,
        keys: entry.keys
    }));
}

function isShortcutKey(shortcuts: Shortcuts, candidate: string | undefined): candidate is keyof Shortcuts {
    if (!candidate) return false;
    return Object.hasOwn(shortcuts, candidate) || Object.hasOwn(DEFAULT_SHORTCUT_LABELS, candidate);
}

function resolveShortcutKey(shortcuts: Shortcuts, payload: ShortcutUpdatePayload): keyof Shortcuts | undefined {
    if (isShortcutKey(shortcuts, payload.key)) return payload.key;

    const fromPrefixed = payload.shortcut?.replace(/^ds_shortcut_/, '');
    if (isShortcutKey(shortcuts, fromPrefixed)) return fromPrefixed;

    if (!payload.label) return undefined;

    for (const [key, entry] of Object.entries(shortcuts)) {
        if (entry?.label === payload.label) return key as keyof Shortcuts;
    }

    for (const [key, label] of Object.entries(DEFAULT_SHORTCUT_LABELS)) {
        if (label === payload.label) return key as keyof Shortcuts;
    }

    return undefined;
}

export function applyShortcutUpdate(
    shortcuts: Shortcuts,
    payload: ShortcutUpdatePayload
): { updated: Shortcuts; changed: boolean } {
    if (!payload || typeof payload.keys !== 'string' || payload.keys.length === 0) {
        return { updated: shortcuts, changed: false };
    }

    const matchedKey = resolveShortcutKey(shortcuts, payload);
    if (!matchedKey) {
        return { updated: shortcuts, changed: false };
    }

    const current = shortcuts[matchedKey] as Shortcut | undefined;
    const next: Shortcut = {
        label: payload.label || current?.label || DEFAULT_SHORTCUT_LABELS[matchedKey],
        originalValue: payload.originalValue ?? payload.keys,
        keys: payload.keys
    };

    return {
        updated: {
            ...shortcuts,
            [matchedKey]: next
        },
        changed: true
    };
}
