import { defineStore } from 'pinia';
import { XDebugYml } from '../../shared/types/xdebug';

type Current = {
    current: XDebugYml;
    active: boolean;
};

export const useXDebug = defineStore('xdebug', {
    state: (): Current =>
        <Current>{
            current: {},
            active: false
        },
    actions: {
        setCurrent(config: any) {
            this.current = config;
        }
    }
});
