<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { CheckIcon } from '@heroicons/vue/24/outline';
import { useToastStore } from '@ui/stores/toast';
import { useOnboardingStore, type OnboardingView } from '@/store/onboarding';
import StepDump from './StepDump.vue';
import StepInstall from './StepInstall.vue';
import StepProject from './StepProject.vue';
import StepTools from './StepTools.vue';

type Step = Exclude<OnboardingView, 'idle'>;

const onboarding = useOnboardingStore();
const toast = useToastStore();
const { t } = useI18n();

const STEPS: Step[] = ['project', 'install', 'tools', 'dump'];
const PANELS: Record<Step, Component> = {
    project: StepProject,
    install: StepInstall,
    tools: StepTools,
    dump: StepDump
};

const step = computed(() => onboarding.view as Step);
const position = computed(() => STEPS.indexOf(step.value));
const name = computed(() => onboarding.project?.name ?? '');
const connectionMissing = computed(() => onboarding.items.connection === 'warning');
const untouched = computed(() => onboarding.itemKeys.every((key) => onboarding.items[key] === 'idle'));

const title = computed(() => {
    if (step.value === 'project') return t('onboarding.project.title');
    if (step.value === 'tools') return t('onboarding.tools.title');
    if (step.value === 'dump') return t('onboarding.dump.title');
    if (onboarding.failure) return t('onboarding.install.stopped');
    if (onboarding.installing) return t('onboarding.install.setting_up', { name: name.value });
    if (onboarding.installed) {
        return connectionMissing.value
            ? t('onboarding.install.not_connected')
            : t('onboarding.install.ready', { name: name.value });
    }
    return t('onboarding.install.set_up', { name: name.value });
});

const subtitle = computed(() => {
    if (step.value === 'project') return t('onboarding.project.subtitle');
    if (step.value === 'tools') return t('onboarding.tools.subtitle');
    if (step.value === 'dump') return t(`onboarding.dump.subtitle_${onboarding.kind}`);
    return '';
});

const canGoTo = (index: number) => index < position.value && !onboarding.busy && (index === 0 || !onboarding.manual);

const goTo = (index: number) => {
    if (index === 0) onboarding.start();
    else if (STEPS[index] === 'tools') onboarding.openTools();
    else onboarding.view = STEPS[index];
};

const saveTools = async () => {
    if (!(await onboarding.saveTools())) toast.show(t('onboarding.tools.plugins_failed'), 'warning', 8000);
};

const heading = ref<HTMLElement | null>(null);
const scroller = ref<HTMLElement | null>(null);
watch(step, async () => {
    await nextTick();
    scroller.value?.scrollTo({ top: 0 });
    heading.value?.focus({ preventScroll: true });
});
</script>

<template>
    <div
        data-ld-part="onboarding"
        :data-step="step"
        class="@container flex flex-col overflow-hidden text-[13px] leading-5 text-base-content select-none"
    >
        <div class="grid shrink-0 grid-cols-[1fr_auto] items-center px-4 pt-3 @xl:grid-cols-[1fr_auto_1fr]">
            <ol
                class="flex gap-3 @xl:col-start-2 @xl:gap-6"
                :aria-label="$t('onboarding.steps_label')"
            >
                <li
                    v-for="(item, index) in STEPS"
                    :key="item"
                >
                    <component
                        :is="canGoTo(index) ? 'button' : 'span'"
                        :type="canGoTo(index) ? 'button' : undefined"
                        class="flex items-center gap-2 rounded-md p-0.5 text-xs"
                        :class="[
                            index === position ? 'font-semibold text-base-content' : 'text-base-content/60',
                            { 'cursor-pointer hover:text-base-content': canGoTo(index) }
                        ]"
                        :aria-current="index === position ? 'step' : undefined"
                        @click="canGoTo(index) && goTo(index)"
                    >
                        <span
                            class="grid size-5 place-items-center rounded-full text-ld-xs font-semibold"
                            :class="
                                index === position
                                    ? 'bg-primary text-primary-content'
                                    : index < position
                                      ? 'bg-success/20 text-success'
                                      : 'bg-base-content/10'
                            "
                        >
                            <CheckIcon
                                v-if="index < position"
                                class="size-3"
                                stroke-width="2.5"
                                aria-hidden="true"
                            />
                            <template v-else>{{ index + 1 }}</template>
                        </span>
                        <span :class="{ 'hidden @xl:inline': index !== position }">{{
                            $t(`onboarding.step_${item}`)
                        }}</span>
                    </component>
                </li>
            </ol>
            <button
                type="button"
                class="cursor-pointer justify-self-end rounded px-1 text-xs text-base-content/70 underline decoration-base-content/30 underline-offset-3 hover:text-base-content disabled:cursor-default disabled:opacity-45"
                data-testid="onboarding-skip"
                :disabled="onboarding.busy"
                @click="onboarding.skip()"
            >
                {{ $t('onboarding.skip') }}
            </button>
        </div>

        <div
            ref="scroller"
            class="flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
            <div class="m-auto w-full max-w-[600px] px-5 py-4">
                <h1
                    ref="heading"
                    tabindex="-1"
                    class="text-center text-[21px] leading-tight font-semibold tracking-[-0.015em] text-balance outline-none!"
                >
                    {{ title }}
                </h1>
                <p
                    v-if="step === 'install'"
                    class="mt-1.5 mb-5 text-center text-base-content/60 [overflow-wrap:anywhere]"
                >
                    <span class="font-mono text-xs">{{ onboarding.project?.path }}</span>
                    <button
                        v-if="untouched"
                        type="button"
                        class="ml-2 cursor-pointer text-xs underline decoration-base-content/30 underline-offset-3 hover:text-base-content"
                        @click="onboarding.choose()"
                    >
                        {{ $t('onboarding.install.change_folder') }}
                    </button>
                </p>
                <p
                    v-else
                    class="mt-1.5 mb-5 text-center text-base-content/60"
                >
                    {{ subtitle }}
                </p>

                <component :is="PANELS[step]" />
            </div>
        </div>

        <div
            v-if="(step === 'install' && !onboarding.failure) || step === 'tools'"
            class="mx-auto flex w-full max-w-[600px] shrink-0 justify-end px-5 py-3"
        >
            <button
                v-if="step === 'tools'"
                type="button"
                class="btn btn-sm btn-primary"
                data-testid="onboarding-continue"
                :disabled="onboarding.busy"
                @click="saveTools"
            >
                {{
                    onboarding.xdebug.status === 'running'
                        ? $t('onboarding.tools.installing_xdebug')
                        : $t(onboarding.saving ? 'onboarding.saving' : 'onboarding.continue')
                }}
            </button>
            <button
                v-else-if="onboarding.installed"
                type="button"
                class="btn btn-sm btn-primary"
                data-testid="onboarding-continue"
                @click="onboarding.openTools()"
            >
                {{ $t(connectionMissing ? 'onboarding.continue_anyway' : 'onboarding.continue') }}
            </button>
            <button
                v-else
                type="button"
                class="btn btn-sm btn-primary"
                data-testid="onboarding-install"
                :disabled="onboarding.installing"
                @click="onboarding.install()"
            >
                {{ $t(onboarding.installing ? 'onboarding.install.installing' : 'onboarding.install.install') }}
            </button>
        </div>
    </div>
</template>

<style>
.ld-onboarding-panel {
    overflow: hidden;
    border: 1px solid color-mix(in oklab, var(--color-base-content) 13%, transparent);
    border-radius: var(--radius-box);
    background: color-mix(in oklab, var(--color-base-content) 3%, transparent);
}
.ld-onboarding-panel > * + * {
    border-top: 1px solid color-mix(in oklab, var(--color-base-content) 9%, transparent);
}
.ld-onboarding-group {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 0.5rem 1.125rem;
    min-width: 0;
}
.ld-onboarding-group + .ld-onboarding-group {
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid color-mix(in oklab, var(--color-base-content) 9%, transparent);
}
.ld-onboarding-group legend {
    float: left;
    grid-column: 1 / -1;
    width: 100%;
    font-weight: 600;
    color: var(--color-base-content);
}
.ld-onboarding-group label {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    cursor: pointer;
}
.ld-onboarding-group label:has(:disabled) {
    cursor: default;
    opacity: 0.5;
}
.ld-onboarding-group input {
    flex: none;
    margin-top: 0.125rem;
}
.ld-onboarding-group b {
    display: block;
    font-weight: 400;
    font-size: 13px;
    color: var(--color-base-content);
}
.ld-onboarding-group small {
    display: block;
    font-size: 0.75rem;
}
</style>
