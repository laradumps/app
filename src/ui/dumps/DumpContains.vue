<script setup lang="ts">
import { computed } from 'vue';
import { Payload } from '@ui/types/Payload';

const containsStyle = computed(() => (props.payload.str_contains?.success ? 'bg-green-500' : 'bg-red-500'));

const containsText = computed(() =>
    props.payload.str_contains?.success ? 'Text contains:' : 'Text does not contain:'
);

const props = defineProps<{
    payload: Payload;
}>();
</script>

<template>
    <div
        class="text-base-content text-xs"
        v-if="props.payload.str_contains"
    >
        <div class="flex w-full left-0 items-center mt-2">
            <div
                class="size-2 mr-2 rounded-full"
                :class="{ [containsStyle]: true }"
            ></div>
            <span class="flex gap-2"
                >{{ containsText }}
                <div class="underline">{{ props.payload.str_contains.search_string }}</div>
            </span>
        </div>
    </div>
</template>
