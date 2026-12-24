<script setup lang="ts">
defineProps<{ tabs: { id: string; label: string; count: number | null }[]; active: string }>();
defineEmits<{ select: [id: string] }>();
</script>

<template>
    <div
        v-if="tabs.length > 1"
        class="flex items-center gap-1 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) overflow-x-auto no-sb"
    >
        <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            class="shrink-0 inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md text-ld-xs font-medium cursor-pointer transition-colors"
            :class="
                active === tab.id
                    ? 'bg-(--lens-accent-soft) text-(--lens-accent-text)'
                    : 'text-muted hover:text-(--lens-strong) hover:bg-(--lens-raised)'
            "
            @click="$emit('select', tab.id)"
        >
            <span>{{ tab.label }}</span>
            <span
                v-if="tab.count"
                class="font-mono text-[10px] opacity-75 tabular-nums"
                >{{ tab.count }}</span
            >
        </button>
    </div>
</template>
