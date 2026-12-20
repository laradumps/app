<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Payload } from '@ui/types/Payload';
import { isViewer } from '../../shared/platform';

const props = defineProps<{
    payload: Payload;
}>();

const emit = defineEmits<{ active: [value: boolean] }>();

// ds()->pause(): PHP waits until this lock is released (Continue) or its timeout passes.
const active = ref(!isViewer);
watch(active, (value) => emit('active', value), { immediate: true });
let timer: ReturnType<typeof setInterval> | null = null;
const now = ref(Date.now());

const remaining = computed(() => {
    const timeout = props.payload.pause?.timeout ?? 0;
    const elapsed = (now.value - new Date(props.payload.date_time).getTime()) / 1000;
    return Math.max(0, Math.ceil(timeout - elapsed));
});

const progress = computed(() => {
    const timeout = props.payload.pause?.timeout ?? 0;
    return timeout ? (remaining.value / timeout) * 100 : 0;
});

const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
};

const refresh = async () => {
    now.value = Date.now();
    if (isViewer || !props.payload.pause?.lock) return stop();
    const state = await window.ipcRenderer.invoke('pause.state', { lock: props.payload.pause.lock });
    active.value = !!state?.active;
    if (!active.value) stop();
};

const resume = async () => {
    if (isViewer || !props.payload.pause?.lock) return;
    await window.ipcRenderer.invoke('pause.continue', { lock: props.payload.pause.lock });
    active.value = false;
    stop();
};

onMounted(() => {
    void refresh();
    timer = setInterval(refresh, 1000);
});

onBeforeUnmount(stop);
</script>

<template>
    <div
        class="w-full flex items-center gap-3 text-sm text-base-content"
        data-ld-part="pause"
    >
        <div class="flex-1 min-w-0">
            <div
                class="font-semibold"
                style="font-family: 'Plus Jakarta Sans Variable', var(--font-sans)"
            >
                {{ active ? $t('execution_paused') : $t('pause_continued') }}
            </div>
            <div
                v-if="active && payload.pause?.timeout"
                class="mt-1.5 flex items-center gap-2 text-ld-xs text-base-content/60"
            >
                <span class="flex-1 h-[3px] rounded-full bg-base-content/10 overflow-hidden">
                    <span
                        class="block h-full bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                        :style="{ width: `${progress}%` }"
                    ></span>
                </span>
                <span class="font-sans tabular-nums">{{ $t('pause_timeout', { seconds: remaining }) }}</span>
            </div>
        </div>
        <button
            v-if="active"
            type="button"
            class="btn btn-sm btn-primary"
            @click.stop="resume"
        >
            {{ $t('pause_continue') }}
        </button>
    </div>
</template>
