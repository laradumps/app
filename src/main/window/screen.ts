import { basename } from 'path';
import { BrowserWindow, BrowserWindowConstructorOptions } from 'electron';
import { isMac } from '../platform';
import * as settings from '../settings';
import { applyBlur, loadPage, pagePreferences, windowsChrome } from './chrome';
import { appIconPath } from './app-icon';

export const SCREEN_WIDTH = 880;
export const SCREEN_HEIGHT = 746;

export const createScreenWindow = (screen: string, project = ''): BrowserWindow => {
    const options: BrowserWindowConstructorOptions = {
        width: SCREEN_WIDTH,
        height: SCREEN_HEIGHT,
        show: false,
        resizable: true,
        alwaysOnTop: true,
        ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 12, y: 11 } } : {}),
        icon: appIconPath(settings.getSettings().app_icon),
        webPreferences: pagePreferences()
    };

    windowsChrome(options);
    const blurActive = applyBlur(options);

    const window = new BrowserWindow(options);
    window.setMenu(null);
    loadPage(
        window,
        `screen=${screen}${project ? `&project=${encodeURIComponent(basename(project))}` : ''}${blurActive ? '&blur=1' : ''}`
    );

    return window;
};
