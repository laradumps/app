<script setup>
import { ref, computed, onUnmounted } from 'vue';

const props = defineProps({
    orientation: { type: String, default: 'vertical' },
    initialSplit: { type: Number, default: 50 }
});

const emit = defineEmits(['resize']);

const splitRoot = ref(null);
const paneA = ref(null);
const paneB = ref(null);
const splitter = ref(null);
const splitPosition = ref(props.initialSplit);
const isDragging = ref(false);

const paneAStyle = computed(() => {
    if (props.orientation === 'horizontal') {
        return { height: `${splitPosition.value}%` };
    }

    return { width: `${splitPosition.value}%` };
});

const startDrag = (e) => {
    isDragging.value = true;
    document.addEventListener('mousemove', onDrag, true);
    document.addEventListener('mouseup', stopDrag, true);
    e.preventDefault();
};

const onDrag = (e) => {
    if (!isDragging.value || !splitRoot.value) return;

    const rect = splitRoot.value.getBoundingClientRect();
    let newPosition;

    if (props.orientation === 'horizontal') {
        const y = e.clientY - rect.top;
        newPosition = (y / rect.height) * 100;
    } else {
        const x = e.clientX - rect.left;
        newPosition = (x / rect.width) * 100;
    }

    newPosition = Math.max(10, Math.min(90, newPosition));
    splitPosition.value = newPosition;

    emit('resize', { splitPosition: newPosition });
};

const stopDrag = () => {
    isDragging.value = false;
    document.removeEventListener('mousemove', onDrag, true);
    document.removeEventListener('mouseup', stopDrag, true);
};

onUnmounted(() => {
    document.removeEventListener('mousemove', onDrag, true);
    document.removeEventListener('mouseup', stopDrag, true);
});
</script>

<template>
    <div
        ref="splitRoot"
        class="split-root"
        :class="{ horizontal: orientation === 'horizontal' }"
    >
        <div
            ref="paneA"
            class="pane pane-a"
            :style="paneAStyle"
        >
            <slot name="pane-a"></slot>
        </div>
        <div
            ref="splitter"
            class="divider"
            role="separator"
            :aria-orientation="orientation === 'horizontal' ? 'horizontal' : 'vertical'"
            :aria-valuenow="Math.round(splitPosition)"
            aria-valuemin="10"
            aria-valuemax="90"
            aria-label="Resize panes"
            @mousedown="startDrag"
        ></div>
        <div
            ref="paneB"
            class="pane pane-b"
        >
            <slot name="pane-b"></slot>
        </div>
    </div>
</template>

<style scoped>
@reference "../../renderer/styles.css";

.split-root {
    @apply w-full h-full min-w-0 min-h-0 relative flex;
}

.split-root.horizontal {
    @apply flex-col;
}

.pane {
    @apply overflow-hidden relative flex flex-col min-w-0 min-h-0;
}

.pane-a {
    @apply shrink-0;
}

.split-root:not(.horizontal) > .pane-a {
    @apply h-full;
}

.split-root.horizontal > .pane-a {
    @apply w-full;
}

.pane-b {
    @apply flex-1 min-w-0 min-h-0;
}

.divider {
    position: relative;
    z-index: 40;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 0.375rem;
    height: 100%;
    cursor: col-resize;
    user-select: none;
    background: transparent;
    margin: var(--divider-m, 0);
}

.divider::before {
    content: '';
    position: absolute;
    inset-block: 0;
    left: 50%;
    width: 1px;
    transform: translateX(-0.5px);
    background-color: color-mix(in oklab, var(--color-base-content) 12%, transparent);
    transition: background-color 150ms ease;
}

.divider::after {
    content: '';
    position: relative;
    width: 2px;
    height: 2rem;
    border-radius: 9999px;
    background-color: color-mix(in oklab, var(--color-base-content) 22%, transparent);
    transition: background-color 150ms ease;
    pointer-events: none;
}

.divider:hover::before,
.divider:active::before,
.divider:hover::after,
.divider:active::after {
    background-color: color-mix(in oklab, var(--ld-accent, var(--color-primary)) 65%, transparent);
}

.split-root.horizontal .divider {
    width: 100%;
    height: 0.375rem;
    cursor: row-resize;
}

.split-root.horizontal .divider::before {
    inset-block: auto;
    inset-inline: 0;
    top: 50%;
    left: 0;
    width: 100%;
    height: 1px;
    transform: translateY(-0.5px);
}

.split-root.horizontal .divider::after {
    width: 2rem;
    height: 2px;
}
</style>
