import { computed } from 'vue';
import { appPlatform } from '../../shared/platform';

export function useWindowsNative() {
    return computed(() => appPlatform === 'win32');
}

export function useNativeSkin() {
    return computed(() => appPlatform === 'darwin' || appPlatform === 'win32');
}

export const modKey = (event: KeyboardEvent | MouseEvent) => (appPlatform === 'darwin' ? event.metaKey : event.ctrlKey);
