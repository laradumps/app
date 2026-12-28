import { ref } from 'vue';

const KEY = 'laradumps.requests-sidebar';
const DEFAULT_WIDTH = 288;

const stored = (): { docked?: boolean; open?: boolean; width?: number } => {
    try {
        return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    } catch {
        return {};
    }
};
const saved = stored();
const docked = ref(saved.docked === true);
const open = ref(saved.open !== false);
const width = ref(Number(saved.width) || DEFAULT_WIDTH);

export const clampSidebar = (value: number, paneWidth: number) =>
    Math.round(Math.max(220, Math.min(value, paneWidth * 0.4)));

export function useRequestSidebar() {
    const save = () =>
        localStorage.setItem(KEY, JSON.stringify({ docked: docked.value, open: open.value, width: width.value }));
    const reset = () => {
        width.value = DEFAULT_WIDTH;
        save();
    };
    return { docked, open, width, save, reset };
}
