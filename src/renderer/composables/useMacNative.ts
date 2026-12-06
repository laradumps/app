import { computed } from 'vue';
import { appPlatform } from '../../shared/platform';

export function useMacNative() {
    return computed(() => appPlatform === 'darwin');
}
