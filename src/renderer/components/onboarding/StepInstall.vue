<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { ClipboardDocumentIcon, CubeIcon, DocumentTextIcon, SignalIcon } from '@heroicons/vue/24/outline';
import { useCopy } from '@/composables/useCopy';
import { useSettingsStore } from '@ui/stores/settings';
import { packageRequirement } from '@shared/install-command';
import { useOnboardingStore } from '@/store/onboarding';
import CodeText from './CodeText.vue';
import OnboardingRow from './OnboardingRow.vue';

type Key = 'package' | 'config' | 'connection';

const onboarding = useOnboardingStore();
const copy = useCopy();
const { t } = useI18n();

const ICONS: Record<Key, Component> = { package: CubeIcon, config: DocumentTextIcon, connection: SignalIcon };

const packageName = computed(() =>
    onboarding.kind === 'laravel' ? 'laradumps/laradumps' : 'laradumps/laradumps-core'
);
const settingsStore = useSettingsStore();
const requireCommand = computed(
    () => `composer require ${packageRequirement(onboarding.kind, settingsStore.settings.version)} --dev -W`
);
const upToDate = computed(() => onboarding.project?.installed && !onboarding.project.outdated);
const started = computed(() => onboarding.itemKeys.some((key) => onboarding.items[key] !== 'idle'));

const title = (key: Key) =>
    ({ package: packageName.value, config: 'laradumps.yaml', connection: t('onboarding.install.connection') })[key];

const statusText = (key: Key): string => {
    const status = onboarding.items[key];
    const project = onboarding.project;
    if (status === 'running') {
        if (key === 'connection') return t('onboarding.install.connection_running');
        return onboarding.command || t(`onboarding.install.${key}_running`);
    }
    if (status === 'ok') {
        if (upToDate.value && onboarding.project?.hasConfig && key !== 'connection') {
            return t(key === 'package' ? 'onboarding.install.already' : 'onboarding.install.config_kept');
        }
        return t(key === 'package' && upToDate.value ? 'onboarding.install.already' : `onboarding.install.${key}_ok`);
    }
    if (status === 'failed') {
        return t(
            key === 'package' && onboarding.failure?.reason === 'composer_missing'
                ? 'onboarding.install.composer_missing'
                : `onboarding.install.${key}_failed`
        );
    }
    if (status === 'warning') return t('onboarding.install.connection_missing');
    if (started.value) return t('onboarding.install.waiting');
    if (key === 'package' && upToDate.value) return t('onboarding.install.already');
    if (key === 'package' && project?.installed) return t('onboarding.install.package_update');
    if (key === 'config' && project?.hasConfig) {
        return t(upToDate.value ? 'onboarding.install.config_keep' : 'onboarding.install.config_replace');
    }
    return t(`onboarding.install.${key}_idle`);
};

const hint = (key: Key): string => {
    if (['ok', 'failed', 'warning'].includes(onboarding.items[key])) return '';
    if (key === 'package') return t(`onboarding.install.package_hint_${onboarding.kind}`);
    if (key === 'config') {
        if (!onboarding.project?.hasConfig) return t('onboarding.install.config_hint');
        return t(upToDate.value ? 'onboarding.install.config_hint_keep' : 'onboarding.install.config_hint_replace');
    }
    return t('onboarding.install.connection_hint');
};
</script>

<template>
    <div class="ld-onboarding-panel">
        <div
            role="status"
            class="flex items-center justify-between px-3.5 py-2 text-xs text-base-content/75"
        >
            <span>{{
                $t('onboarding.install.ready_count', { n: onboarding.readyCount, total: onboarding.itemKeys.length })
            }}</span>
            <span class="h-1 w-24 overflow-hidden rounded-full bg-base-content/12">
                <span
                    class="block h-full bg-success transition-[width] duration-300 motion-reduce:transition-none"
                    :style="{ width: `${(onboarding.readyCount / onboarding.itemKeys.length) * 100}%` }"
                ></span>
            </span>
        </div>

        <OnboardingRow
            v-for="key in onboarding.itemKeys"
            :key="key"
            :icon="ICONS[key]"
            :title="title(key)"
            :status="onboarding.items[key]"
            :status-text="statusText(key)"
            :mono="onboarding.items[key] === 'running' && key !== 'connection' && !!onboarding.command"
            :data-testid="`onboarding-${key}`"
            :data-status="onboarding.items[key]"
        >
            <template
                v-if="hint(key)"
                #hint
                ><CodeText :text="hint(key)"
            /></template>
            <template
                v-if="onboarding.items[key] === 'running'"
                #default
            >
                <progress
                    class="progress progress-primary block h-1 w-full"
                    :aria-label="title(key)"
                ></progress>
            </template>
            <template
                v-else-if="onboarding.items[key] === 'failed'"
                #default
            >
                <p v-if="onboarding.failure?.reason === 'composer_missing'">
                    {{ $t('onboarding.install.composer_missing_hint') }}
                </p>
                <p
                    v-else
                    class="select-text whitespace-pre-wrap font-mono [overflow-wrap:anywhere]"
                >
                    {{ onboarding.failure?.detail }}
                </p>
                <div class="mt-2 flex flex-wrap gap-2">
                    <button
                        type="button"
                        class="btn btn-sm btn-primary"
                        data-testid="onboarding-retry"
                        @click="onboarding.install()"
                    >
                        {{ $t('onboarding.try_again') }}
                    </button>
                    <button
                        v-if="key === 'package'"
                        type="button"
                        class="btn btn-sm"
                        @click="copy(requireCommand)"
                    >
                        <ClipboardDocumentIcon class="size-4" />
                        {{ $t('onboarding.copy_command') }}
                    </button>
                </div>
            </template>
            <template
                v-else-if="onboarding.items[key] === 'warning'"
                #default
            >
                <p><CodeText :text="$t('onboarding.install.connection_missing_hint')" /></p>
                <button
                    type="button"
                    class="btn btn-sm mt-2"
                    @click="onboarding.testConnection()"
                >
                    {{ $t('onboarding.install.test_again') }}
                </button>
            </template>
        </OnboardingRow>

        <details
            v-if="onboarding.log.length"
            class="group"
        >
            <summary class="cursor-pointer px-3.5 py-2 text-xs text-base-content/70 hover:text-base-content">
                {{ $t('onboarding.install.log') }}
            </summary>
            <pre
                class="max-h-40 select-text overflow-auto whitespace-pre-wrap px-3.5 pb-3 font-mono text-ld-xs text-base-content/70 [overflow-wrap:anywhere]"
                >{{ onboarding.log.join('\n') }}</pre>
        </details>
    </div>
</template>
