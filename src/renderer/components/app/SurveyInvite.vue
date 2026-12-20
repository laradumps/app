<script setup lang="ts">
import { computed } from 'vue';
import { XMarkIcon } from '@heroicons/vue/20/solid';
import { useSettingsStore } from '@ui/stores/settings';
import { SURVEY, surveyVisible } from '@ui/survey';

const settingsStore = useSettingsStore();
const visible = computed(() => surveyVisible(settingsStore.settings.survey_invite_dismissed));

const dismiss = () => {
    settingsStore.settings.survey_invite_dismissed = 1;
    settingsStore.update();
};
</script>

<template>
    <div
        v-if="visible"
        data-ld-part="survey-invite"
        class="flex w-full max-w-sm items-center gap-3 rounded-lg border border-base-content/10 bg-base-content/[0.03] py-2 pl-3 pr-1.5 text-left text-ld-xs leading-4 text-base-content/70"
    >
        <span class="min-w-0 flex-1">LaraDumps: 7 quick questions (1 minute)</span>
        <a
            :href="SURVEY.url"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex h-6 shrink-0 items-center rounded-ld-sm bg-primary px-2.5 font-medium text-primary-content transition-colors hover:bg-primary/85"
            @click="dismiss"
            >Take the survey</a
        >
        <button
            type="button"
            aria-label="Close"
            title="Close"
            class="grid size-6 shrink-0 place-items-center rounded-ld-sm text-base-content/50 transition-colors hover:bg-base-content/10 hover:text-base-content cursor-pointer"
            @click="dismiss"
        >
            <XMarkIcon class="size-3.5" />
        </button>
    </div>
</template>
