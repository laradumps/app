<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import { emptyExample, exampleTokens } from '@ui/empty-examples';
import { sinceLabel } from '@ui/since-label';
import { usePayloadStore } from '@ui/stores/payload';

const props = defineProps<{ screen: string; lastAt?: Date | string | number | null }>();

const { t, locale } = useI18n();
const payloadStore = usePayloadStore();

const now = ref(Date.now());
const ticker = window.setInterval(() => (now.value = Date.now()), 30_000);
onUnmounted(() => window.clearInterval(ticker));

const tokens = computed(() => exampleTokens(emptyExample(props.screen)));
const lastAt = computed(() => {
    const last =
        props.lastAt ?? (payloadStore.get(props.screen).at(-1) as { date_time?: Date | string } | undefined)?.date_time;
    const time = last ? new Date(last).getTime() : NaN;
    return Number.isNaN(time) ? null : time;
});
const since = computed(() =>
    lastAt.value === null ? '' : sinceLabel(lastAt.value, Math.max(now.value, lastAt.value), locale.value)
);
const STRING_CLASS = 'text-[color-mix(in_oklab,var(--color-success)_55%,var(--color-base-content))]/70';
</script>

<template>
    <div
        data-ld-part="list-tail"
        class="ld-list-tail relative isolate flex-1 min-h-0 overflow-hidden"
    >
        <div class="ld-list-tail-body absolute inset-0">
            <div class="absolute inset-0 opacity-60">
                <AmbientBackdrop />
            </div>
            <div class="relative flex size-full flex-col items-center justify-center gap-2.5 px-6 text-center">
                <div class="flex items-center gap-2 text-ld-xs text-base-content/50 select-none">
                    <span
                        aria-hidden="true"
                        class="ld-list-tail-dot size-1.5 rounded-full bg-[#fdbe16]"
                    ></span>
                    {{ t('list_tail.waiting') }}
                </div>
                <code
                    v-if="tokens.length"
                    class="max-w-full truncate font-mono text-sm text-base-content/45 select-text"
                    ><span
                        v-for="(token, index) in tokens"
                        :key="index"
                        :class="token.string ? STRING_CLASS : ''"
                        >{{ token.text }}</span
                    ></code
                >
                <div
                    v-if="since"
                    class="text-ld-2xs text-base-content/35 tabular-nums select-none"
                >
                    {{ t('list_tail.last', { time: since }) }}
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.ld-list-tail {
    container-type: size;
}
@container (height < 9rem) {
    .ld-list-tail-body {
        display: none;
    }
}
.ld-list-tail-dot {
    animation: ld-list-tail-pulse 2.4s ease-in-out infinite;
}
@keyframes ld-list-tail-pulse {
    50% {
        opacity: 0.25;
    }
}
:global(html[data-inactive]) .ld-list-tail-dot {
    animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
    .ld-list-tail-dot {
        animation: none;
    }
}
</style>
