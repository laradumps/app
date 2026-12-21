<script setup lang="ts">
import { computed, ref } from 'vue';
import { CommandLineIcon, FolderIcon } from '@heroicons/vue/24/outline';
import { useSettingsStore } from '@ui/stores/settings';
import { packageRequirement } from '@shared/install-command';
import { useOnboardingStore } from '@/store/onboarding';
import CodeText from './CodeText.vue';
import CopyCode from './CopyCode.vue';
import OnboardingRow from './OnboardingRow.vue';

const onboarding = useOnboardingStore();
const showCommands = ref(false);
const choosing = ref(false);

const settingsStore = useSettingsStore();
const commands = computed(() => [
    `composer require ${packageRequirement(onboarding.manualKind, settingsStore.settings.version)} --dev -W`,
    onboarding.manualKind === 'laravel' ? 'php artisan ds:init' : 'vendor/bin/laradumps init'
]);

const choose = async () => {
    choosing.value = true;
    try {
        await onboarding.choose();
    } finally {
        choosing.value = false;
    }
};
</script>

<template>
    <div class="ld-onboarding-panel">
        <OnboardingRow
            :icon="FolderIcon"
            :title="$t('onboarding.project.folder')"
        >
            <template #hint>
                <p
                    v-if="onboarding.invalidFolder"
                    role="alert"
                    class="text-error"
                >
                    <CodeText :text="$t('onboarding.project.folder_invalid', { name: onboarding.invalidFolder })" />
                </p>
                <template v-else>{{ $t('onboarding.project.folder_hint') }}</template>
            </template>
            <template #end>
                <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    data-testid="onboarding-choose"
                    :disabled="choosing"
                    @click="choose"
                >
                    {{ $t('onboarding.project.choose') }}
                </button>
            </template>
        </OnboardingRow>
        <OnboardingRow
            :icon="CommandLineIcon"
            :title="$t('onboarding.project.terminal')"
        >
            <template #hint>{{ $t('onboarding.project.terminal_hint') }}</template>
            <template #end>
                <button
                    type="button"
                    class="btn btn-sm"
                    data-testid="onboarding-commands"
                    :aria-expanded="showCommands"
                    @click="showCommands = !showCommands"
                >
                    {{ $t(showCommands ? 'onboarding.project.hide' : 'onboarding.project.show') }}
                </button>
            </template>
            <template
                v-if="showCommands"
                #default
            >
                <div class="grid gap-2">
                    <div class="inline-flex justify-self-start gap-0.5 rounded-field bg-base-content/7 p-0.5">
                        <button
                            v-for="[kind, label] in [
                                ['laravel', 'Laravel'],
                                ['php', 'PHP']
                            ] as const"
                            :key="kind"
                            type="button"
                            class="cursor-pointer rounded-[0.3125rem] px-2.5 py-0.5"
                            :class="
                                onboarding.manualKind === kind
                                    ? 'bg-base-100 text-base-content ring-1 ring-base-content/12'
                                    : 'text-base-content/65 hover:text-base-content'
                            "
                            :aria-pressed="onboarding.manualKind === kind"
                            @click="onboarding.manualKind = kind"
                        >
                            {{ label }}
                        </button>
                    </div>
                    <CopyCode
                        v-for="line in commands"
                        :key="line"
                        :code="line"
                    />
                    <button
                        type="button"
                        class="btn btn-sm justify-self-start"
                        @click="onboarding.goManual()"
                    >
                        {{ $t('onboarding.project.ran') }}
                    </button>
                </div>
            </template>
        </OnboardingRow>
    </div>
</template>
