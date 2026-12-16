<script setup lang="ts">
import dayjs from 'dayjs';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RepeatInfo } from '@ui/utils/repeats';

const props = defineProps<{ repeat?: RepeatInfo; tone?: string }>();
const { t } = useI18n();

const title = computed(() =>
    props.repeat
        ? t('repeats.badge', { n: props.repeat.count, time: dayjs(props.repeat.first).format('HH:mm:ss') })
        : ''
);
</script>

<template>
    <span
        v-if="repeat && repeat.count > 1"
        :key="repeat.count"
        data-ld-part="repeat-badge"
        class="ld-repeat-badge inline-flex items-center shrink-0 h-[1.125rem] px-1.5 rounded-full font-mono text-ld-2xs font-semibold tabular-nums"
        :class="tone || 'bg-base-content/10 text-base-content/85'"
        :title="title"
        >×{{ repeat.count }}</span
    >
</template>

<style scoped>
.ld-repeat-badge {
    animation: ld-repeat-bump 0.35s ease-out;
}

@keyframes ld-repeat-bump {
    40% {
        transform: scale(1.2);
    }
}

@media (prefers-reduced-motion: reduce) {
    .ld-repeat-badge {
        animation: none;
    }
}
</style>
