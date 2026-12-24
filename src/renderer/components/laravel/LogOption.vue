<script setup lang="ts">
defineProps<{ label: string; checked: boolean }>();
defineEmits<{ toggle: [] }>();
</script>

<template>
    <button
        type="button"
        role="menuitemcheckbox"
        :aria-checked="checked"
        class="flex items-center justify-between gap-3 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 cursor-pointer transition-colors"
        @click.stop="$emit('toggle')"
    >
        <span class="truncate">{{ label }}</span>
        <span
            aria-hidden="true"
            class="relative inline-flex items-center shrink-0 w-7 h-4 rounded-full transition-colors"
            :class="checked ? 'bg-primary' : 'bg-base-content/20'"
        >
            <span
                class="size-3 rounded-full bg-white shadow-xs transition-transform"
                :class="checked ? 'translate-x-3.5' : 'translate-x-0.5'"
            ></span>
        </span>
    </button>
</template>
