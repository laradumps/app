<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import { emptyHeroTopOffset } from '@/utils/emptyHeroOffset';
import { emptyExample, emptyMacTitle, exampleTokens } from '@ui/empty-examples';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import logo from '../../../img/icon.png';

const props = defineProps<{ screen: string }>();

const { t } = useI18n();
const nativeSkin = useNativeSkin();

const heroRef = ref<HTMLElement | null>(null);
const innerRef = ref<HTMLElement | null>(null);
const topOffset = ref(160);

const example = computed(() => emptyExample(props.screen));
const tokens = computed(() => exampleTokens(example.value.slice(0, -1)));
const lastToken = computed(() => exampleTokens(example.value).at(-1));
const STRING_CLASS = 'text-[color-mix(in_oklab,var(--color-success)_70%,var(--color-base-content))]';
const tokenClass = (isString: boolean) => (isString ? STRING_CLASS : 'text-base-content/85');
const title = computed(() => (nativeSkin.value ? emptyMacTitle(props.screen) : t('empty')));

let observer: ResizeObserver | null = null;

const updateOffset = () => {
    const hero = heroRef.value;
    if (!hero) return;
    const stage = hero.closest<HTMLElement>('[data-ld-part="screen-stage"]');
    const stageRect = (stage ?? hero).getBoundingClientRect();
    const heroRect = hero.getBoundingClientRect();
    if (stageRect.height <= 0) return;
    const headerHeight = stage ? Math.max(0, Math.round(heroRect.top - stageRect.top + stage.scrollTop)) : 0;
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
    if (typeof ResizeObserver === 'undefined' || !heroRef.value) return;
    observer = new ResizeObserver(updateOffset);
    observer.observe(heroRef.value);
    const stage = heroRef.value.closest<HTMLElement>('[data-ld-part="screen-stage"]');
    if (stage && stage !== heroRef.value) observer.observe(stage);
};

onMounted(() => {
    updateOffset();
    connectObserver();
});

onActivated(() => {
    updateOffset();
    connectObserver();
});

onDeactivated(disconnectObserver);
onUnmounted(disconnectObserver);

watch(
    () => props.screen,
    () => nextTick(updateOffset)
);
</script>

<template>
    <div
        ref="heroRef"
        data-ld-part="empty-hero"
        class="relative isolate flex size-full min-h-[18rem] items-start justify-center overflow-hidden"
    >
        <AmbientBackdrop />
        <div
            ref="innerRef"
            class="w-full max-w-xl px-6 pb-8"
            :style="{ paddingTop: `${topOffset}px` }"
        >
            <div class="flex items-center gap-3 select-none">
                <div class="relative size-8 shrink-0">
                    <div
                        aria-hidden="true"
                        class="ld-logo-glow absolute -inset-4 rounded-full bg-[#fdbe16]/20 blur-xl"
                    ></div>
                    <img
                        :src="logo"
                        alt=""
                        class="relative size-8 drop-shadow-lg"
                    />
                </div>
                <div class="text-ld-xs font-semibold uppercase tracking-[0.25em] text-base-content/45">LaraDumps</div>
            </div>

            <div
                v-if="example"
                class="mt-8"
            >
                <code class="ld-empty-big min-w-0 break-words font-mono select-text"
                    ><span
                        v-for="(token, index) in tokens"
                        :key="index"
                        :class="tokenClass(token.string)"
                        >{{ token.text }}</span
                    ><span class="whitespace-nowrap"
                        ><span :class="tokenClass(lastToken?.string ?? false)">{{ example.slice(-1) }}</span
                        ><span
                            aria-hidden="true"
                            class="ld-empty-caret"
                        ></span></span
                ></code>
            </div>

            <h1 class="mt-6 text-base font-semibold text-base-content select-none">{{ title }}</h1>
            <p class="mt-1 text-sm text-base-content/55 select-none">{{ t('empty_message') }}</p>
        </div>
    </div>
</template>

<style scoped>
.ld-empty-big {
    font-size: clamp(1.125rem, 2.6vw, 1.75rem);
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
