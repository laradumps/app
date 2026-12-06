<script setup lang="ts">
import { Payload } from '@ui/types/Payload';

const props = defineProps<{
    payload: Payload;
}>();

</script>

<template>
    <div class="flex flex-col gap-3">
        <div
            class="text-base-content text-sm tracking-wider"
            v-text="payload.model?.className"
        ></div>

        <div v-safe-html="payload.model?.attributes[0]"></div>
        <div
            class="flex flex-col gap-2"
            v-show="payload.model?.relations.length > 0"
        >
            <span>Relations</span>
            <div v-safe-html="payload.model?.relations[0]"></div>
        </div>
    </div>
</template>
