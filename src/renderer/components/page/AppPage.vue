<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { closePages } from '@/composables/usePages';

/**
 * Settings and Cloud: a page over the dumps with a left menu (nav slot) and the content. The title bar
 * (TheNavBar) shows its title and a back button; Esc goes back too, unless it is meant for a dialog or a field.
 */
const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || (event.target as HTMLElement | null)?.closest('dialog, input, select, textarea'))
        return;
    closePages();
};
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
    <div class="ld-page absolute inset-0 z-30 flex bg-base-100 text-sm">
        <slot name="nav" />
        <!-- Top padding on the inner box: on the scroller it would leave a gap above sticky panel headers. -->
        <div class="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-7 pb-6 bg-base-100">
            <div class="max-w-3xl pt-5">
                <slot />
            </div>
        </div>
    </div>
</template>
