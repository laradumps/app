<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ToolbarIcon from '@/components/Icons/ToolbarIcon.vue';
import { useProjectRail } from '@/composables/useProjectRail';
import { useProjectShelfStore } from '@/store/project-shelf';

const { t } = useI18n();
const shelfStore = useProjectShelfStore();
const { hasRail, toggleRail } = useProjectRail();

const waiting = computed(() => !hasRail.value && shelfStore.rail.some((path) => shelfStore.unseen[path] > 0));
const label = computed(() =>
    [t(hasRail.value ? 'projects.hide' : 'projects.show'), waiting.value && t('projects.waiting')]
        .filter(Boolean)
        .join(', ')
);
</script>

<template>
    <button
        type="button"
        data-ld-part="rail-toggle"
        :title="label"
        :aria-label="label"
        :aria-expanded="hasRail"
        class="relative grid size-7 shrink-0 place-items-center rounded-md text-base-content/60 [-webkit-app-region:no-drag] hover:bg-base-content/8 hover:text-base-content focus-visible:outline-2 focus-visible:outline-base-content"
        @click="toggleRail()"
    >
        <ToolbarIcon
            name="sidebar"
            class="size-4"
        />
        <span
            v-if="waiting"
            aria-hidden="true"
            class="absolute top-0.5 right-0.5 size-2 rounded-full bg-success ring-2 ring-base-200"
        ></span>
    </button>
</template>
