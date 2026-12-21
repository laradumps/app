<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CommandLineIcon } from '@heroicons/vue/24/outline';
import { useOnboardingStore } from '@/store/onboarding';
import { usePausePayloadStore } from '@/store/pauses';
import { firstDumpCode, tinkerCommand } from '@/utils/onboarding';
import CopyCode from './CopyCode.vue';
import OnboardingRow from './OnboardingRow.vue';

const onboarding = useOnboardingStore();
const pauseStore = usePausePayloadStore();
const { t } = useI18n();
const code = computed(() => firstDumpCode(onboarding.project?.name ?? t('onboarding.dump.my_app')));
</script>

<template>
    <div>
        <CopyCode
            :code="code"
            big
        />
        <div
            v-if="onboarding.kind === 'laravel'"
            class="ld-onboarding-panel mt-3"
        >
            <OnboardingRow
                :icon="CommandLineIcon"
                :title="$t('onboarding.dump.terminal')"
            >
                <template #hint>{{ $t('onboarding.dump.terminal_hint') }}</template>
                <template #default><CopyCode :code="tinkerCommand(onboarding.runner)" /></template>
            </OnboardingRow>
        </div>
        <p
            role="status"
            class="mt-5 flex items-center justify-center gap-2 font-mono text-xs"
            :class="pauseStore.is_paused ? 'text-warning' : 'text-base-content/70'"
        >
            <span
                aria-hidden="true"
                class="size-1.5 rounded-full"
                :class="pauseStore.is_paused ? 'bg-warning' : 'bg-success motion-safe:animate-pulse'"
            ></span>
            {{
                pauseStore.is_paused
                    ? $t('welcome.paused')
                    : $t('onboarding.dump.waiting', { address: '127.0.0.1:9191' })
            }}
        </p>
    </div>
</template>
