<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useXDebug } from '@/store/xdebug';
import { BugAntIcon } from '@heroicons/vue/24/outline';

const xDebugStore = useXDebug();
const { active: isXdebugActive } = storeToRefs(xDebugStore);

const toggleXdebug = () => {
    window.dispatchEvent(new Event('ld-toggle-xdebug'));
};
</script>

<template>
    <a
        role="switch"
        tabindex="0"
        :aria-checked="isXdebugActive"
        class="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md transition-colors cursor-pointer outline-none text-base-content/70 hover:bg-base-content/5 hover:text-base-content focus-visible:ring-2 focus-visible:ring-primary/60"
        @click.stop="toggleXdebug"
        @keydown.enter.prevent="toggleXdebug"
        @keydown.space.prevent="toggleXdebug"
        :title="isXdebugActive ? 'Disable Xdebug' : 'Enable Xdebug'"
    >
        <div class="flex items-center gap-2">
            <BugAntIcon
                class="size-3.5"
                :class="{ 'text-success': isXdebugActive }"
            />
            <span class="font-medium text-xs">Xdebug</span>
        </div>
        <input
            type="checkbox"
            class="toggle toggle-success toggle-xs pointer-events-none"
            :checked="isXdebugActive"
        />
    </a>
</template>
