<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ClipboardDocumentIcon } from '@heroicons/vue/24/outline';
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import { emptyExample, emptyMacTitle, exampleTokens } from '@ui/empty-examples';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useToastStore } from '@ui/stores/toast';
import logo from '../../../img/icon.png';

const props = defineProps<{ screen: string }>();

const { t } = useI18n();
const toast = useToastStore();
const nativeSkin = useNativeSkin();

const example = computed(() => emptyExample(props.screen));
const tokens = computed(() => exampleTokens(example.value.slice(0, -1)));
const lastToken = computed(() => exampleTokens(example.value).at(-1));
const STRING_CLASS = 'text-[color-mix(in_oklab,var(--color-success)_70%,var(--color-base-content))]';
const tokenClass = (isString: boolean) => (isString ? STRING_CLASS : 'text-base-content/85');
const title = computed(() => (nativeSkin.value ? emptyMacTitle(props.screen) : t('empty')));

async function copy() {
    await navigator.clipboard.writeText(example.value);
    toast.show(t('toast_copied_to_clipboard'), 'success');
}
</script>

<template>
    <div
        data-ld-part="empty-hero"
        class="relative isolate flex size-full min-h-[18rem] items-center justify-center overflow-hidden"
    >
        <AmbientBackdrop />
        <div class="w-full max-w-xl px-6 py-10">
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
                class="mt-8 flex items-center gap-3"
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
                <button
                    type="button"
                    class="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-base-content/30 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :aria-label="t('welcome.copy')"
                    :title="t('welcome.copy')"
                    @click="copy"
                >
                    <ClipboardDocumentIcon class="size-5" />
                </button>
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
