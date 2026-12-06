<script setup lang="ts">
import { isDumpTree } from '@ui/utils/dumpTree';

// One value of a v5 body: a DumpTree renders as a tree, anything else as plain text (never parsed as HTML).
defineProps<{ value: unknown }>();
</script>

<template>
    <div
        v-if="isDumpTree(value)"
        v-safe-html="value"
    ></div>
    <span
        v-else
        class="whitespace-pre-wrap break-words"
        >{{ typeof value === 'object' ? JSON.stringify(value) : String(value) }}</span
    >
</template>
