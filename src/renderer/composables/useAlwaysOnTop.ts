import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue';

interface AlwaysOnTopEntry {
    state: Ref<boolean>;
    count: number;
    stopWatch?: () => void;
    onReply?: (_event: unknown, arg: { is_always_on_top: boolean }) => void;
    onToggle?: () => void;
}

const entries = new Map<string, AlwaysOnTopEntry>();

export function useAlwaysOnTop(windowName = 'main') {
    let entry = entries.get(windowName);
    if (!entry) {
        entry = { state: ref(false), count: 0 };
        entries.set(windowName, entry);
    }

    const toggleAlwaysOnTop = () => {
        entry!.state.value = !entry!.state.value;
        window.ipcRenderer?.send(`${windowName}:toggle-always-on-top`, entry!.state.value);
    };

    onMounted(() => {
        entry!.count += 1;
        if (entry!.count === 1) {
            entry!.onReply = (_event: unknown, arg: { is_always_on_top: boolean }) => {
                entry!.state.value = Boolean(arg?.is_always_on_top);
            };
            entry!.onToggle = toggleAlwaysOnTop;
            entry!.stopWatch = watch(entry!.state, (on) => {
                if (windowName === 'main') {
                    window.ipcRenderer?.send('menu:state', { alwaysOnTop: on });
                }
            });
            window.ipcRenderer?.send(`${windowName}:is-always-on-top`);
            window.ipcRenderer?.on(`${windowName}:is-always-on-top`, entry!.onReply);
            window.ipcRenderer?.on('app:local-shortcut-execute::always_on_top', entry!.onToggle);
            window.addEventListener('ld-toggle-always-on-top', entry!.onToggle);
        }
    });

    onUnmounted(() => {
        entry!.count = Math.max(0, entry!.count - 1);
        if (entry!.count === 0) {
            if (entry!.onReply) window.ipcRenderer?.removeListener(`${windowName}:is-always-on-top`, entry!.onReply);
            if (entry!.onToggle) {
                window.ipcRenderer?.removeListener('app:local-shortcut-execute::always_on_top', entry!.onToggle);
                window.removeEventListener('ld-toggle-always-on-top', entry!.onToggle);
            }
            entry!.stopWatch?.();
            entry!.onReply = undefined;
            entry!.onToggle = undefined;
            entry!.stopWatch = undefined;
        }
    });

    return {
        isAlwaysOnTop: entry.state,
        toggleAlwaysOnTop
    };
}
