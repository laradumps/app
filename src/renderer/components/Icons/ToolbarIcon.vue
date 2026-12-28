<script setup lang="ts">
defineProps<{
    name: 'pause' | 'play' | 'trash' | 'search' | 'dots' | 'sidebar';
}>();
</script>

<template>
    <svg
        v-if="name === 'play'"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
    >
        <path d="M8 5v14l11-7z" />
    </svg>
    <svg
        v-else-if="name === 'dots'"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
    >
        <circle
            cx="5"
            cy="12"
            r="1.7"
        />
        <circle
            cx="12"
            cy="12"
            r="1.7"
        />
        <circle
            cx="19"
            cy="12"
            r="1.7"
        />
    </svg>
    <svg
        v-else
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        :stroke-width="name === 'search' ? '1.9' : '1.8'"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
        <template v-if="name === 'pause'">
            <rect
                x="6"
                y="4"
                width="4"
                height="16"
                rx="1"
            />
            <rect
                x="14"
                y="4"
                width="4"
                height="16"
                rx="1"
            />
        </template>
        <path
            v-else-if="name === 'trash'"
            d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"
        />
        <template v-else-if="name === 'sidebar'">
            <rect
                x="3"
                y="4"
                width="18"
                height="16"
                rx="2.5"
            />
            <path d="M9 4v16" />
        </template>
        <template v-else>
            <circle
                cx="11"
                cy="11"
                r="7"
            />
            <path d="m21 21-4.3-4.3" />
        </template>
    </svg>
</template>
