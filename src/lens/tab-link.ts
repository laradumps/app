export const TAB_CHANNEL = 'laradumps-lens';
export const TAB_LOCK = 'laradumps-lens-tab';
export const LIVEWIRE_EVENT = 'laradumps:livewire';
export const INERTIA_EVENT = 'laradumps:inertia';

export type TabMessage =
    { type: 'tab-open' } | { type: 'page'; boot: unknown } | { type: 'ajax'; page: string; id: string } | { type: 'livewire'; page: string; entry: unknown }
    | { type: 'inertia'; page: string; entry: unknown };

export const openChannel = (): BroadcastChannel | null =>
    typeof BroadcastChannel === 'function' ? new BroadcastChannel(TAB_CHANNEL) : null;
