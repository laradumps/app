<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { usePayloadStore } from '@ui/stores/payload';

const PLAY_MS = 2800;
const COOLDOWN_MS = 15000;
const ERROR_LABELS = ['error', 'emergency'];

const payloadStore = usePayloadStore();
const winking = ref(false);
let lastPlayedAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// Like a Messenger wink: an error dump (red or labelled error) plays a full-window animation drawn by the theme.
const play = () => {
    const now = Date.now();
    if (winking.value || now - lastPlayedAt < COOLDOWN_MS) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    lastPlayedAt = now;
    winking.value = true;
    timer = setTimeout(() => (winking.value = false), PLAY_MS);
};

const stopListening = payloadStore.$onAction(({ name, args }) => {
    const content = args[0] as { color?: unknown; with_label?: { label?: string } } | undefined;
    const isError =
        (name === 'add' && (content?.color === 'red' || ERROR_LABELS.includes(content?.with_label?.label ?? ''))) ||
        (name === 'updateColorPayload' && (content?.color as { color?: string })?.color === 'red') ||
        (name === 'updateLabelPayload' && ERROR_LABELS.includes(content?.with_label?.label ?? ''));

    if (isError) play();
});

onUnmounted(() => {
    stopListening();
    clearTimeout(timer);
});
</script>

<template>
    <div
        v-if="winking"
        data-ld-part="wink"
        aria-hidden="true"
        class="fixed inset-0 z-[450] overflow-hidden pointer-events-none"
    >
        <span data-ld-part="wink-art"></span>
    </div>
</template>

<style>
/* Keyframes live here because theme CSS is nested under [data-theme], where @keyframes is not allowed. */
@keyframes ld-wink-pop {
    0% {
        transform: translateY(110%) scale(0.6);
        opacity: 0;
    }
    16% {
        transform: translateY(-4%) scale(1.06);
        opacity: 1;
    }
    24% {
        transform: translateY(0) scale(1);
    }
    34%,
    54%,
    74% {
        transform: rotate(-5deg);
    }
    44%,
    64% {
        transform: rotate(5deg);
    }
    86% {
        transform: none;
        opacity: 1;
    }
    100% {
        transform: translateY(8%) scale(0.92);
        opacity: 0;
    }
}

@keyframes ld-wink-fade {
    0%,
    100% {
        opacity: 0;
    }
    12%,
    86% {
        opacity: 1;
    }
}
</style>
