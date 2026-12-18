<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Payload } from '@ui/types/Payload';
import { isViewer } from '../../shared/platform';

const props = defineProps<{
    payload: Payload;
}>();

// ds()->pause(): PHP waits until this lock is released (Continue) or its timeout passes.
const active = ref(!isViewer);
let timer: ReturnType<typeof setInterval> | null = null;

const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
};

const refresh = async () => {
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
    timer = setInterval(refresh, 2000);
});

onBeforeUnmount(stop);
</script>

<template>
    <div
        class="w-full flex items-center gap-3 text-sm text-base-content"
        data-ld-part="pause"
    >
        <span
            class="inline-block size-2 rounded-full"
            :class="active ? 'bg-warning animate-pulse' : 'bg-base-content/30'"
        />
        <div class="flex-1 min-w-0">
            <div class="font-semibold">{{ active ? $t('execution_paused') : $t('pause_continued') }}</div>
            <div
                v-if="active && payload.pause?.timeout"
                class="text-ld-xs text-base-content/55"
            >
                {{ $t('pause_timeout', { seconds: payload.pause.timeout }) }}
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
