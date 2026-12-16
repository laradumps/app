import { ref, type ComputedRef, type Ref } from 'vue';
import { BAR_HEIGHT, clampPanel, PANEL_WIDTH } from './useLensPersistence.ts';

export function clampDrawerHeight(clientY: number, viewportHeight: number, barHeight = BAR_HEIGHT): number {
    return Math.max(barHeight, Math.min(viewportHeight - clientY, viewportHeight * 0.85));
}

export function nextResizedPanelWidth(startWidth: number, startX: number, clientX: number, viewportWidth: number): number {
    const raw = startWidth - (clientX - startX);
    return Math.max(200, Math.min(raw, Math.max(200, viewportWidth * 0.5)));
}

export function useLensResize(opts: {
    drawerHeight: Ref<number>;
    panelWidth: Ref<number>;
    barOnly: ComputedRef<boolean>;
    collapsed: Ref<boolean>;
    unfold: () => void;
    saveState: () => void;
}) {
    const isDragging = ref(false);
    const resizingPanel = ref(false);

    const onMouseDownResize = (e: MouseEvent) => {
        e.preventDefault();
        isDragging.value = true;

        const onMouseMove = (moveEvent: MouseEvent) => {
            if (opts.barOnly.value) opts.unfold();
            else if (opts.collapsed.value) opts.collapsed.value = false;
            opts.drawerHeight.value = clampDrawerHeight(moveEvent.clientY, window.innerHeight, BAR_HEIGHT);
        };

        const onMouseUp = () => {
            isDragging.value = false;
            window.removeEventListener('mousemove', onMouseMove, true);
            window.removeEventListener('mouseup', onMouseUp, true);
            window.removeEventListener('blur', onMouseUp);
            opts.saveState();
        };

        window.addEventListener('mousemove', onMouseMove, true);
        window.addEventListener('mouseup', onMouseUp, true);
        window.addEventListener('blur', onMouseUp);
    };

    const onMouseDownPanel = (e: MouseEvent) => {
        e.preventDefault();
        resizingPanel.value = true;
        const startX = e.clientX;
        const startWidth = opts.panelWidth.value;

        const onMouseMove = (moveEvent: MouseEvent) => {
            opts.panelWidth.value = clampPanel(startWidth - (moveEvent.clientX - startX));
        };

        const onMouseUp = () => {
            resizingPanel.value = false;
            window.removeEventListener('mousemove', onMouseMove, true);
            window.removeEventListener('mouseup', onMouseUp, true);
            window.removeEventListener('blur', onMouseUp);
            opts.saveState();
        };

        window.addEventListener('mousemove', onMouseMove, true);
        window.addEventListener('mouseup', onMouseUp, true);
        window.addEventListener('blur', onMouseUp);
    };

    const resetPanel = () => {
        opts.panelWidth.value = PANEL_WIDTH;
        opts.saveState();
    };

    return {
        isDragging,
        resizingPanel,
        onMouseDownResize,
        onMouseDownPanel,
        resetPanel
    };
}
