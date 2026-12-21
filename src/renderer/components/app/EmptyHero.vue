<script setup lang="ts">
import {
    computed,
    inject,
    nextTick,
    onActivated,
    onDeactivated,
    onMounted,
    onUnmounted,
    ref,
    watch,
    type ComputedRef
} from 'vue';
import { useI18n } from 'vue-i18n';
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import SurveyInvite from '@/components/app/SurveyInvite.vue';
import { emptyHeroTopOffset } from '@/utils/emptyHeroOffset';
import { emptyExample, emptyMacTitle, exampleTokens } from '@ui/empty-examples';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { usePausePayloadStore } from '@/store/pauses';
import { useOnboardingStore } from '@/store/onboarding';
import logo from '../../../img/icon.png';

const props = defineProps<{ screen: string }>();

type SharedBackdrop = {
    active: ComputedRef<boolean>;
    mount: () => () => void;
};

const sharedBackdrop = inject<SharedBackdrop | null>('sharedBackdrop', null);
let releaseBackdrop: (() => void) | null = null;

const acquireBackdrop = () => {
    if (!releaseBackdrop && sharedBackdrop?.active.value) releaseBackdrop = sharedBackdrop.mount();
};

const dropBackdrop = () => {
    releaseBackdrop?.();
    releaseBackdrop = null;
};

const { t } = useI18n();
const { isTerminal } = useThemeLayout();
const nativeSkin = useNativeSkin();
const pauseStore = usePausePayloadStore();
const onboarding = useOnboardingStore();

const heroRef = ref<HTMLElement | null>(null);
const innerRef = ref<HTMLElement | null>(null);
const topOffset = ref(160);

type CodeToken = { text: string; kind: 'string' | 'paren' | 'plain' };

const tokenize = (source: string): CodeToken[] =>
    exampleTokens(source).flatMap((token) =>
        token.string
            ? [{ text: token.text, kind: 'string' as const }]
            : token.text
                  .split(/([()])/)
                  .filter((part) => part !== '')
                  .map((part) => ({
                      text: part,
                      kind: part === '(' || part === ')' ? ('paren' as const) : ('plain' as const)
                  }))
    );

const example = computed(() => emptyExample(props.screen));
const tokens = computed(() => tokenize(example.value.slice(0, -1)));
const lastToken = computed(() => tokenize(example.value).at(-1));
const STRING_CLASS = 'text-[color-mix(in_oklab,var(--color-success)_55%,var(--color-base-content))]/65';
const TOKEN_CLASSES: Record<CodeToken['kind'], string> = {
    string: STRING_CLASS,
    paren: 'text-[#fdbe16]/70',
    plain: 'text-base-content/50'
};
const tokenClass = (kind: CodeToken['kind'] = 'plain') => TOKEN_CLASSES[kind];
const title = computed(() =>
    isTerminal.value
        ? t('empty')
        : emptyMacTitle(props.screen).replace(/ ([A-Z])(?=[a-z])/g, (_, c: string) => ` ${c.toLowerCase()}`)
);

let observer: ResizeObserver | null = null;

const updateOffset = () => {
    const hero = heroRef.value;
    if (!hero) return;
    const splitStage = hero.closest<HTMLElement>('[data-ld-split="vertical"]');
    const stage = splitStage ?? hero.closest<HTMLElement>('[data-ld-part="screen-stage"]');
    const stageRect = (stage ?? hero).getBoundingClientRect();
    const heroRect = hero.getBoundingClientRect();
    if (stageRect.height <= 0) return;
    const headerHeight = stage
        ? Math.max(0, Math.round(heroRect.top - stageRect.top + (splitStage ? 0 : stage.scrollTop)))
        : 0;
    const next = emptyHeroTopOffset(stageRect.height, headerHeight);
    topOffset.value = next;
    if (innerRef.value) {
        innerRef.value.style.paddingTop = `${next}px`;
    }
};

const disconnectObserver = () => {
    observer?.disconnect();
    observer = null;
};

const connectObserver = () => {
    disconnectObserver();
    if (nativeSkin.value || typeof ResizeObserver === 'undefined' || !heroRef.value) return;
    observer = new ResizeObserver(updateOffset);
    observer.observe(heroRef.value);
    const stage =
        heroRef.value.closest<HTMLElement>('[data-ld-split="vertical"]') ??
        heroRef.value.closest<HTMLElement>('[data-ld-part="screen-stage"]');
    if (stage && stage !== heroRef.value) observer.observe(stage);
};

onMounted(() => {
    acquireBackdrop();
    updateOffset();
    connectObserver();
});

onActivated(() => {
    acquireBackdrop();
    updateOffset();
    connectObserver();
});

onDeactivated(() => {
    dropBackdrop();
    disconnectObserver();
});
onUnmounted(() => {
    dropBackdrop();
    disconnectObserver();
});

watch(
    () => sharedBackdrop?.active.value ?? false,
    (active) => (active ? acquireBackdrop() : dropBackdrop())
);

watch(
    () => props.screen,
    () => nextTick(updateOffset)
);
</script>

<template>
    <div
        v-if="nativeSkin"
        ref="heroRef"
        data-ld-part="empty-hero"
        data-ld-native
        class="flex size-full min-h-[14rem] items-center justify-center px-6 pb-8 text-center select-none"
    >
        <div class="flex max-w-sm flex-col items-center">
            <img
                v-if="screen === 'home'"
                :src="logo"
                alt=""
                class="mb-5 size-10 opacity-40 grayscale-[35%]"
            />
            <h1 class="text-[15px] font-medium tracking-[-0.01em] text-base-content/75">
                {{ screen === 'home' ? t('welcome.ready_title') : title }}
            </h1>
            <p class="mt-1 text-[13px] leading-5 text-base-content/40">
                {{ screen === 'home' ? t('welcome.ready_subtitle') : t('empty_message') }}
            </p>
            <button
                v-if="screen === 'home' && onboarding.canSetUp"
                type="button"
                class="btn btn-sm mt-4"
                @click="onboarding.start()"
            >
                {{ t('onboarding.set_up') }}
            </button>
            <p
                v-if="screen === 'home'"
                class="mt-5 inline-flex items-center gap-1.5 font-mono text-ld-xs"
                :class="pauseStore.is_paused ? 'text-warning' : 'text-base-content/40'"
            >
                <span
                    aria-hidden="true"
                    class="size-1.5 rounded-full"
                    :class="pauseStore.is_paused ? 'bg-warning' : 'bg-success/80'"
                ></span>
                {{ pauseStore.is_paused ? t('welcome.paused') : t('welcome.listening', { address: '127.0.0.1:9191' }) }}
            </p>
            <SurveyInvite
                v-if="screen === 'home'"
                class="mt-6 select-text"
            />
        </div>
    </div>
    <div
        v-else
        ref="heroRef"
        data-ld-part="empty-hero"
        class="relative isolate flex size-full min-h-[18rem] items-start justify-center overflow-hidden"
    >
        <AmbientBackdrop v-if="!sharedBackdrop?.active.value" />
        <div
            ref="innerRef"
            class="w-full max-w-xl px-6 pb-8"
            :style="{ paddingTop: `${topOffset}px` }"
        >
            <div class="flex h-8 items-center gap-3 select-none">
                <template v-if="screen === 'home'">
                    <div class="relative size-8 shrink-0">
                        <div
                            aria-hidden="true"
                            class="ld-logo-glow absolute -inset-4 rounded-full bg-[#fdbe16]/10 blur-xl"
                        ></div>
                        <img
                            :src="logo"
                            alt=""
                            class="relative size-8 opacity-70 saturate-75"
                        />
                    </div>
                    <div
                        data-ld-part="hero-wordmark"
                        class="text-ld-xs font-semibold uppercase tracking-[0.25em] text-base-content/50"
                    >
                        LaraDumps
                    </div>
                </template>
            </div>

            <div
                v-if="example"
                class="mt-8"
            >
                <code class="ld-empty-big min-w-0 break-words font-mono select-text"
                    ><span
                        v-for="(token, index) in tokens"
                        :key="index"
                        :data-ld-token="token.kind"
                        :class="tokenClass(token.kind)"
                        >{{ token.text }}</span
                    ><span class="whitespace-nowrap"
                        ><span
                            :data-ld-token="lastToken?.kind"
                            :class="tokenClass(lastToken?.kind)"
                            >{{ example.slice(-1) }}</span
                        ><span
                            v-if="screen === 'home'"
                            aria-hidden="true"
                            class="ld-empty-caret"
                        ></span></span
                ></code>
            </div>

            <h1 class="mt-6 text-base font-semibold text-base-content/65 select-none">{{ title }}</h1>
            <p class="mt-1 text-sm text-base-content/40 select-none">{{ t('empty_message') }}</p>
            <button
                v-if="screen === 'home' && onboarding.canSetUp"
                type="button"
                class="btn btn-sm mt-4"
                @click="onboarding.start()"
            >
                {{ t('onboarding.set_up') }}
            </button>
            <SurveyInvite
                v-if="screen === 'home'"
                class="mt-6"
            />
        </div>
    </div>
</template>

<style scoped>
[data-ld-part='empty-hero'] {
    container-type: inline-size;
}
.ld-empty-big {
    font-size: clamp(0.7rem, 2.85cqi, 1.25rem);
    font-weight: 500;
    line-height: 1.2;
    letter-spacing: -0.03em;
}
.ld-empty-caret {
    display: inline-block;
    width: 0.5ch;
    height: 0.9em;
    margin-inline-start: 2px;
    vertical-align: -0.08em;
    background-color: #fdbe16;
    animation: ld-empty-blink 1.1s steps(2) infinite;
}
@keyframes ld-empty-blink {
    50% {
        opacity: 0;
    }
}
:global(html[data-inactive]) .ld-empty-caret {
    animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
    .ld-empty-caret {
        animation: none;
    }
}
</style>
