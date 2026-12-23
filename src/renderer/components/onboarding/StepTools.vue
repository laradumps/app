<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    BugAntIcon,
    CheckIcon,
    ClipboardDocumentIcon,
    MagnifyingGlassIcon,
    SparklesIcon
} from '@heroicons/vue/24/outline';
import { useCopy } from '@/composables/useCopy';
import { useOnboardingStore, type ItemStatus, type XdebugStatus } from '@/store/onboarding';
import { useSettingsStore } from '@ui/stores/settings';
import CodeText from './CodeText.vue';
import CopyCode from './CopyCode.vue';
import OnboardingRow from './OnboardingRow.vue';

const onboarding = useOnboardingStore();
const settingsStore = useSettingsStore();
const claudeCommand = computed(
    () =>
        `claude mcp add --scope user --transport http laradumps http://127.0.0.1:${settingsStore.settings.mcp_port || 3002}/mcp`
);
const copy = useCopy();
const { t, te } = useI18n();

const shownPlugins = computed(() => onboarding.plugins.filter((plugin) => plugin.installed));
const pluginHint = (id: string, fallback: string) =>
    te(`onboarding.tools.plugin_${id}`) ? t(`onboarding.tools.plugin_${id}`) : fallback;

const XDEBUG_ROW: Record<XdebugStatus, ItemStatus> = {
    checking: 'running',
    not_installed: 'idle',
    needs_config: 'warning',
    no_php: 'warning',
    ddev: 'idle',
    running: 'idle',
    ready: 'ok',
    failed: 'failed'
};

const xdebugText = computed(() => {
    const { status, info } = onboarding.xdebug;
    const where = info?.label ?? '';
    if (status === 'running') return where;
    return [t(`onboarding.tools.xdebug_${status}`), status === 'failed' ? '' : where].filter(Boolean).join(' · ');
});

const STEP_CLASS: Record<string, string> = { error: 'text-error', pending: 'text-base-content/55' };
</script>

<template>
    <div class="grid gap-3">
        <section
            v-if="onboarding.kind === 'laravel'"
            class="ld-onboarding-panel"
            aria-label="Lens"
        >
            <OnboardingRow
                :icon="MagnifyingGlassIcon"
                title="Lens"
            >
                <template #hint>{{ $t('onboarding.tools.lens_hint') }}</template>
                <template #end
                    ><span class="text-xs text-success">{{ $t('onboarding.tools.installed') }}</span></template
                >
                <template #default>
                    <fieldset class="ld-onboarding-group">
                        <legend>{{ $t('onboarding.tools.capture') }}</legend>
                        <label
                            v-for="all in [false, true]"
                            :key="String(all)"
                        >
                            <input
                                type="radio"
                                name="onboarding-capture"
                                class="radio radio-xs radio-primary"
                                :checked="onboarding.capture.all === all"
                                @change="onboarding.capture.all = all"
                            />
                            <span
                                ><b>{{ $t(all ? 'onboarding.tools.capture_all' : 'onboarding.tools.capture_base') }}</b
                                ><small>{{
                                    $t(all ? 'onboarding.tools.capture_all_hint' : 'onboarding.tools.capture_base_hint')
                                }}</small></span
                            >
                        </label>
                    </fieldset>
                    <fieldset
                        v-if="onboarding.loadingPlugins || shownPlugins.length"
                        class="ld-onboarding-group"
                    >
                        <legend>{{ $t('onboarding.tools.plugins') }}</legend>
                        <span
                            v-if="onboarding.loadingPlugins"
                            class="loading loading-spinner loading-xs text-base-content/50"
                            role="img"
                            :aria-label="$t('onboarding.in_progress')"
                        ></span>
                        <template v-else>
                            <label
                                v-for="plugin in shownPlugins"
                                :key="plugin.id"
                            >
                                <input
                                    v-model="onboarding.pickedPlugins"
                                    type="checkbox"
                                    class="checkbox checkbox-xs checkbox-primary"
                                    :value="plugin.id"
                                />
                                <span
                                    ><b>{{ plugin.label }}</b
                                    ><small>{{ pluginHint(plugin.id, plugin.description) }}</small></span
                                >
                            </label>
                        </template>
                    </fieldset>
                    <fieldset class="ld-onboarding-group">
                        <legend>{{ $t('onboarding.tools.dumps') }}</legend>
                        <label>
                            <input
                                v-model="onboarding.capture.dumps"
                                type="checkbox"
                                class="checkbox checkbox-xs checkbox-primary"
                                data-testid="onboarding-capture-dumps"
                            />
                            <span
                                ><b><CodeText :text="$t('onboarding.tools.dumps_capture')" /></b
                                ><small><CodeText :text="$t('onboarding.tools.dumps_capture_hint')" /></small
                            ></span>
                        </label>
                        <label>
                            <input
                                v-model="onboarding.capture.keep"
                                type="checkbox"
                                class="checkbox checkbox-xs checkbox-primary"
                                :disabled="!onboarding.capture.dumps"
                            />
                            <span
                                ><b>{{ $t('onboarding.tools.dumps_keep') }}</b
                                ><small>{{ $t('onboarding.tools.dumps_keep_hint') }}</small></span
                            >
                        </label>
                    </fieldset>
                </template>
            </OnboardingRow>
        </section>

        <section
            class="ld-onboarding-panel"
            aria-label="Xdebug"
            data-testid="onboarding-xdebug"
            :data-status="onboarding.xdebug.status"
        >
            <OnboardingRow
                :icon="BugAntIcon"
                title="Xdebug"
                :status="XDEBUG_ROW[onboarding.xdebug.status]"
                :status-text="xdebugText"
            >
                <template #hint>{{ $t('onboarding.tools.xdebug_hint') }}</template>
                <template
                    v-if="onboarding.xdebug.status === 'not_installed' || onboarding.xdebug.status === 'needs_config'"
                    #end
                >
                    <button
                        type="button"
                        class="btn btn-sm"
                        data-testid="onboarding-xdebug-install"
                        @click="onboarding.installXdebug()"
                    >
                        {{
                            $t(
                                onboarding.xdebug.status === 'not_installed'
                                    ? 'onboarding.tools.install'
                                    : 'onboarding.tools.configure'
                            )
                        }}
                    </button>
                </template>
                <template
                    v-if="onboarding.xdebug.status !== 'checking' && onboarding.xdebug.status !== 'ready'"
                    #default
                >
                    <template v-if="onboarding.xdebug.status === 'ddev'">
                        <p class="mb-2">{{ $t('onboarding.tools.xdebug_ddev_hint') }}</p>
                        <CopyCode code="ddev xdebug on" />
                    </template>
                    <ul
                        v-else-if="onboarding.xdebug.status === 'running'"
                        role="status"
                        class="grid gap-1.5"
                    >
                        <li
                            v-for="step in onboarding.xdebug.steps"
                            :key="step.id"
                            class="grid grid-cols-[1rem_minmax(0,1fr)] items-center gap-2"
                            :class="STEP_CLASS[step.status] ?? 'text-base-content'"
                        >
                            <span class="grid place-items-center">
                                <span
                                    v-if="step.status === 'running'"
                                    class="loading loading-spinner loading-xs text-primary"
                                ></span>
                                <CheckIcon
                                    v-else-if="step.status === 'done' || step.status === 'skipped'"
                                    class="size-3.5 text-success"
                                    aria-hidden="true"
                                />
                                <span
                                    v-else
                                    class="size-1.5 rounded-full bg-current opacity-50"
                                ></span>
                            </span>
                            <span>{{ $t(`onboarding.tools.xdebug_step_${step.id}`) }}</span>
                        </li>
                    </ul>
                    <template v-else-if="onboarding.xdebug.status === 'failed'">
                        <p
                            v-if="onboarding.xdebug.error"
                            class="select-text [overflow-wrap:anywhere]"
                        >
                            {{ onboarding.xdebug.error }}
                        </p>
                        <p>{{ $t('onboarding.tools.xdebug_later') }}</p>
                        <div class="mt-2 flex flex-wrap gap-2">
                            <button
                                type="button"
                                class="btn btn-sm"
                                @click="onboarding.installXdebug()"
                            >
                                {{ $t('onboarding.try_again') }}
                            </button>
                            <button
                                v-if="onboarding.xdebug.prompt"
                                type="button"
                                class="btn btn-sm"
                                @click="copy(onboarding.xdebug.prompt)"
                            >
                                <ClipboardDocumentIcon class="size-4" />
                                {{ $t('onboarding.tools.copy_prompt') }}
                            </button>
                        </div>
                    </template>
                    <p v-else-if="onboarding.xdebug.status === 'no_php'">{{ $t('onboarding.tools.xdebug_later') }}</p>
                    <p v-else>
                        {{ $t(`onboarding.tools.xdebug_change_${onboarding.xdebug.info?.kind}`) }}
                        {{ $t('onboarding.tools.xdebug_slower') }}
                    </p>
                </template>
            </OnboardingRow>
        </section>

        <section
            class="ld-onboarding-panel"
            aria-label="MCP"
            data-testid="onboarding-agent"
        >
            <OnboardingRow
                :icon="SparklesIcon"
                :title="$t('onboarding.tools.agent_title')"
                :status="settingsStore.settings.mcp_enabled ? 'idle' : 'warning'"
                :status-text="settingsStore.settings.mcp_enabled ? '' : $t('onboarding.tools.agent_off')"
            >
                <template #hint>{{ $t('onboarding.tools.agent_hint') }}</template>
                <template
                    v-if="settingsStore.settings.mcp_enabled"
                    #default
                >
                    <p class="mb-2">{{ $t('onboarding.tools.agent_claude') }}</p>
                    <CopyCode :code="claudeCommand" />
                    <p class="mt-2">{{ $t('onboarding.tools.agent_others') }}</p>
                </template>
            </OnboardingRow>
        </section>
    </div>
</template>
