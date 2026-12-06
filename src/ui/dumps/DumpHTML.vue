<script setup lang="ts">
import { Payload } from '@ui/types/Payload';

const props = defineProps<{
    payload: Payload;
}>();
</script>

<template>
    <div class="bg-base-100 space-y-2 rounded-sm px-2 py-1">
        <div v-safe-html="props.payload.html"></div>
    </div>
</template>
