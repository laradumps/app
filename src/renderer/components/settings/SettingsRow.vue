<script setup lang="ts">
/** One setting. Rows next to each other form one rounded pane with a hairline between them. */
defineProps<{
    label?: string;
    hint?: string;
}>();
</script>

<template>
    <div class="ld-settings-row flex flex-wrap justify-between items-center gap-x-4 gap-y-2 px-4 py-3">
        <div class="min-w-0 flex-1">
            <div class="text-ld-md font-medium text-base-content">
                <slot name="label">{{ label }}</slot>
            </div>
            <p
                v-if="hint"
                class="mt-0.5 text-ld-xs leading-snug text-base-content/55"
            >
                {{ hint }}
            </p>
        </div>
        <div class="ml-auto max-w-full shrink-0">
            <slot />
        </div>
    </div>
</template>

<style scoped>
.ld-settings-row {
    background: var(--color-base-200);
}
.ld-settings-row + .ld-settings-row {
    border-top: 1px solid color-mix(in oklab, var(--color-base-content) 8%, transparent);
}
.ld-settings-row:not(.ld-settings-row + .ld-settings-row) {
    border-top-left-radius: 0.625rem;
    border-top-right-radius: 0.625rem;
}
.ld-settings-row:not(:has(+ .ld-settings-row)) {
    border-bottom-left-radius: 0.625rem;
    border-bottom-right-radius: 0.625rem;
}
</style>
