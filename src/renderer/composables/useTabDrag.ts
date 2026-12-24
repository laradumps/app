import { onUnmounted, ref, type Ref } from 'vue';
import { useScreenStore } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { useCurrentProject } from '@ui/stores/current-project';

interface TabDragOptions {
    tablist: Ref<HTMLElement | null>;
    isVertical: Ref<boolean>;
    canSplit: Ref<boolean>;
    labelOf: (screenName: string) => string;
    onSplit: (screenName: string, orientation: 'vertical' | 'horizontal') => void;
}

const resolveSplitZone = (clientX: number, clientY: number): 'right' | 'bottom' | null => {
    const mainEl = document.querySelector<HTMLElement>('[data-ld-part="window"] main');
    if (!mainEl) return null;

    const rect = mainEl.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
    }

    const relX = (clientX - rect.left) / Math.max(rect.width, 1);
    const relY = (clientY - rect.top) / Math.max(rect.height, 1);

    return relY > 0.6 && relX < 0.65 ? 'bottom' : 'right';
};

export function useTabDrag({ tablist, isVertical, canSplit, labelOf, onSplit }: TabDragOptions) {
    const screenStore = useScreenStore();
    const splitPanesStore = useSplitPanesStore();
    const currentProjectStore = useCurrentProject();
    const draggingScreen = ref<string | null>(null);
    let justDragged = false;

    let cleanupDrag: (() => void) | null = null;

    const middleOf = (tab: HTMLElement) => {
        const rect = tab.getBoundingClientRect();
        return isVertical.value ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    };

    const liveReorder = (clientX: number, clientY: number, sourceName: string) => {
        const list = tablist.value;
        if (!list) return;

        const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"][data-screen]')).filter(
            (el) => el.offsetParent !== null
        );
        const currentIndex = tabs.findIndex((el) => el.dataset.screen === sourceName);
        if (currentIndex === -1) return;

        const coord = isVertical.value ? clientY : clientX;

        for (let i = 0; i < currentIndex; i++) {
            if (coord < middleOf(tabs[i])) {
                screenStore.reorder(sourceName, tabs[i].dataset.screen!, 'before');
                return;
            }
        }

        for (let i = tabs.length - 1; i > currentIndex; i--) {
            if (coord > middleOf(tabs[i])) {
                screenStore.reorder(sourceName, tabs[i].dataset.screen!, 'after');
                return;
            }
        }
    };

    const isOutsideTabBar = (clientX: number, clientY: number): boolean => {
        const list = tablist.value;
        if (!list) return false;
        const rect = list.getBoundingClientRect();
        const pad = 28;
        return isVertical.value
            ? clientX > rect.right + pad || clientX < rect.left - pad
            : clientY > rect.bottom + pad || clientY < rect.top - pad;
    };

    const onTabPointerDown = (event: PointerEvent, screenName: string) => {
        if (event.button !== 0) return;
        if ((event.target as HTMLElement | null)?.closest('.ld-tab-x')) return;

        const startX = event.clientX;
        const startY = event.clientY;
        const initialOrder = screenStore.screens.map((s) => s.screen_name);
        let active = false;

        const finish = (commit: boolean) => {
            const splitZone = splitPanesStore.dragPreview?.zone ?? null;
            splitPanesStore.dragPreview = null;
            draggingScreen.value = null;
            cleanupDrag?.();
            cleanupDrag = null;

            if (!active) return;

            document.body.style.userSelect = '';
            document.body.style.cursor = '';
            justDragged = true;
            setTimeout(() => {
                justDragged = false;
            }, 0);

            if (commit && splitZone) {
                screenStore.setOrder(initialOrder);
                onSplit(screenName, splitZone === 'right' ? 'vertical' : 'horizontal');
                return;
            }

            if (commit) {
                const newOrder = screenStore.screens.map((s) => s.screen_name);
                const changed = newOrder.some((name, idx) => name !== initialOrder[idx]);
                const projectPath = currentProjectStore.projectInfo?.path;
                if (changed && projectPath) {
                    window.ipcRenderer.send('storage.set-environments-order', {
                        path: projectPath,
                        order: newOrder
                    });
                }
            } else {
                screenStore.setOrder(initialOrder);
            }
        };

        const onMove = (e: PointerEvent) => {
            if (!active) {
                if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
                active = true;
                draggingScreen.value = screenName;
                document.body.style.userSelect = 'none';
                document.body.style.cursor = 'grabbing';
            }

            if (canSplit.value && isOutsideTabBar(e.clientX, e.clientY)) {
                splitPanesStore.dragPreview = {
                    screenName,
                    label: labelOf(screenName),
                    zone: resolveSplitZone(e.clientX, e.clientY),
                    x: e.clientX,
                    y: e.clientY
                };
                return;
            }

            splitPanesStore.dragPreview = null;
            liveReorder(e.clientX, e.clientY, screenName);
        };

        const onUp = () => finish(true);
        const onCancel = () => finish(false);
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') finish(false);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
        window.addEventListener('keydown', onKeyDown);

        cleanupDrag = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            window.removeEventListener('keydown', onKeyDown);
        };
    };

    onUnmounted(() => {
        cleanupDrag?.();
    });

    return { draggingScreen, onTabPointerDown, wasDragged: () => justDragged };
}
