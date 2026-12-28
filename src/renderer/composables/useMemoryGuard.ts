import { onMounted, onUnmounted } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { usePayloadStore } from '@ui/stores/payload';
import { useLogStore } from '@/store/logs';
import { useTailLogStore } from '@/store/tail-log';
import { useProfileStore } from '@/store/profile';
import { useProjectShelfStore } from '@/store/project-shelf';

const SAMPLE_INTERVAL_MS = 10000;
const COOLDOWN_MS = 8000;
const DEFAULT_SOFT_MB = 300;
const DEFAULT_HARD_MB = 450;

type Level = 'soft' | 'hard';

const TARGETS: Record<Level, Record<string, number>> = {
    soft: {
        payload: 200,
        logs: 100,
        tail: 500,
        profile: 50
    },
    hard: { payload: 100, logs: 50, tail: 200, profile: 20 }
};

const SHELF_ITEMS: Record<Level, number> = { soft: 50, hard: 20 };

export function useMemoryGuard() {
    const settingsStore = useSettingsStore();
    const payloadStore = usePayloadStore();
    const logStore = useLogStore();
    const tailLogStore = useTailLogStore();
    const profileStore = useProfileStore();
    const shelfStore = useProjectShelfStore();

    let timer: ReturnType<typeof setInterval> | null = null;
    let cooldownUntil = 0;

    const usedMb = (): number => {
        const memory = (performance as any).memory;
        return memory ? memory.usedJSHeapSize / (1024 * 1024) : 0;
    };

    const recycle = (level: Level): void => {
        const target = TARGETS[level];
        const dropIncoming = level === 'hard';

        if (shelfStore.trim(SHELF_ITEMS[level]) && level === 'soft') {
            (window as any).gc?.();
            return;
        }

        payloadStore.recycle(target.payload);
        logStore.recycle(target.logs, dropIncoming);
        tailLogStore.recycle(target.tail, dropIncoming);
        profileStore.recycle(target.profile);

        (window as any).gc?.();
    };

    const tick = (): void => {
        if (!settingsStore.settings.memory_guard_enabled) return;
        if (Date.now() < cooldownUntil) return;

        const mb = usedMb();
        if (!mb) return;

        const hardMb = Number(settingsStore.settings.memory_hard_mb) || DEFAULT_HARD_MB;
        const softMb = Number(settingsStore.settings.memory_soft_mb) || DEFAULT_SOFT_MB;

        if (mb >= hardMb) {
            recycle('hard');
            cooldownUntil = Date.now() + COOLDOWN_MS;
        } else if (mb >= softMb) {
            recycle('soft');
            cooldownUntil = Date.now() + COOLDOWN_MS;
        }
    };

    onMounted(() => {
        timer = setInterval(tick, SAMPLE_INTERVAL_MS);
    });

    onUnmounted(() => {
        if (timer) clearInterval(timer);
    });
}
