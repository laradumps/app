<script setup lang="ts">
import { Payload } from '@ui/types/Payload';

defineProps<{
    payload: Payload;
}>();
</script>

<template>
    <div
        v-if="payload.mailable"
        class="text-base-content"
    >
        <div v-safe-html="payload.mailable.html"></div>
    </div>
</template>
