<script setup lang="ts">
import { inject, ref } from 'vue';
import type { AiItem } from '../ai-context';

const props = defineProps<{ requestId: string; item: AiItem }>();

const copyForAi = inject<((requestId: string, item?: AiItem) => Promise<string>) | null>(
    'laradumps.lens.copyForAi',
    null
);
const label = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;

const run = async () => {
    if (!copyForAi) return;
    label.value = await copyForAi(props.requestId, props.item);
    clearTimeout(timer);
    timer = setTimeout(() => (label.value = ''), 2000);
};
</script>

<template>
    <button
        v-if="copyForAi && requestId"
        type="button"
        title="Copy a short summary and the lens:context command for an AI chat"
        @click.stop.prevent="run"
    >
        {{ label || 'Copy for AI' }}
    </button>
</template>
