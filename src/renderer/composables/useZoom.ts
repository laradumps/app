let factor = 1;

export const zoomFactor = (): number => factor;

export const setZoom = (value: number, persist = true): void => {
    factor = Math.min(Math.max(Math.round(value * 10) / 10, 0.5), 3);
    window.appZoom.set(factor);
    if (persist) window.ipcRenderer.send('main:update-zoom-level', factor);
};
