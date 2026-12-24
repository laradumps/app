import { BrowserWindow, BrowserWindowConstructorOptions, ipcMain, nativeTheme } from 'electron';
import { join, resolve } from 'path';
import { format } from 'url';
import { isMac, isWindows } from '../platform';
import { getSettings } from '../settings';
import { isOverlayPayload } from './overlay-payload.ts';

const isDev = process.env.NODE_ENV === 'development';

export const pagePreferences = (): BrowserWindowConstructorOptions['webPreferences'] => ({
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    preload: resolve(__dirname, 'preload.cjs')
});

export function loadPage(window: BrowserWindow, query: string): void {
    const page = isDev
        ? 'http://localhost:4999'
        : format({ pathname: join(__dirname, 'app', 'index.html'), protocol: 'file:', slashes: true });
    window.loadURL(`${page}?${query}`);
}

/**
 * Windows: no system title bar, but the real minimize/maximize/close (with Snap Layouts) drawn over the app's own bar.
 * `hiddenInset` alone (macOS only) leaves Windows with no caption buttons at all.
 */
export function windowsChrome(options: BrowserWindowConstructorOptions): void {
    if (!isWindows) return;

    options.titleBarStyle = 'hidden';
    options.titleBarOverlay = {
        color: 'rgba(0, 0, 0, 0)',
        symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1a1a1a',
        height: 39
    };
}

/** Windows 11 backdrop: Mica (default), Mica Alt (`tabbed`, for tabs in the title bar) or Acrylic. */
const MATERIALS = ['mica', 'tabbed', 'acrylic'] as const;
export const windowsMaterial = (stored: unknown): (typeof MATERIALS)[number] =>
    MATERIALS.includes(stored as (typeof MATERIALS)[number]) ? (stored as (typeof MATERIALS)[number]) : 'mica';

const VIBRANCIES: BrowserWindowConstructorOptions['vibrancy'][] = ['fullscreen-ui', 'hud', 'sidebar', 'under-window'];

export function applyBlur(options: BrowserWindowConstructorOptions): boolean {
    const { window_blur, window_blur_mode } = getSettings();
    if (!window_blur || !(isMac || isWindows) || nativeTheme.prefersReducedTransparency) return false;

    options.backgroundColor = '#00000000';
    if (isWindows) {
        options.backgroundMaterial = windowsMaterial(window_blur_mode);
        return true;
    }

    const stored = window_blur_mode as BrowserWindowConstructorOptions['vibrancy'];
    options.vibrancy = VIBRANCIES.includes(stored) ? stored : 'under-window';
    options.visualEffectState = 'followWindow';
    return true;
}

ipcMain.on('main:set-background-material', (event, value: unknown) => {
    if (!isWindows || !MATERIALS.includes(value as (typeof MATERIALS)[number])) return;
    for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.setBackgroundMaterial(windowsMaterial(value));
    }
});

ipcMain.on('main:set-title-bar-overlay', (event, value: unknown) => {
    if (!isWindows || !isOverlayPayload(value)) return;

    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) return;

    window.setTitleBarOverlay({
        color: value.color,
        symbolColor: value.symbolColor,
        // The overlay is sized in screen DIPs; the bar is in CSS px, which the zoom level scales.
        height: Math.round(value.height * event.sender.getZoomFactor())
    });
});
