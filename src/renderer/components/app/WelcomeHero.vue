<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { BookOpenIcon, ClipboardDocumentIcon } from '@heroicons/vue/24/outline';
import { useToastStore } from '@ui/stores/toast';
import { usePausePayloadStore } from '@/store/pauses';
import { hasSeenDump } from '@ui/stores/payload';
import logo from '../../../img/icon.png';

const toast = useToastStore();
const pauseStore = usePausePayloadStore();
const { t } = useI18n();

const SNIPPET = "ds('hello');";
const INSTALL = 'composer require laradumps/laradumps --dev';

const seenDump = hasSeenDump();

async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast.show(t('toast_copied_to_clipboard'), 'success');
}
</script>

<template>
    <div class="ld-home-hero relative w-full max-w-xl px-6 py-10">
        <div class="flex items-center gap-3">
            <div class="relative size-10 shrink-0">
                <div
                    aria-hidden="true"
                    class="ld-logo-glow absolute -inset-5 rounded-full bg-[#fdbe16]/25 blur-xl"
                ></div>
                <img
                    :src="logo"
                    alt=""
                    class="relative size-10 drop-shadow-lg"
                />
            </div>
            <div class="text-ld-xs font-semibold uppercase tracking-[0.25em] text-base-content/45">LaraDumps</div>
            <span
                class="ml-auto inline-flex items-center gap-2 rounded-full border px-3 py-0.5 font-mono text-ld-xs"
                :class="
                    pauseStore.is_paused
                        ? 'border-warning/30 bg-warning/10 text-warning'
                        : 'border-success/25 bg-success/10 text-success'
                "
            >
                <span
                    aria-hidden="true"
                    class="relative flex size-1.5"
                >
                    <span
                        v-if="!pauseStore.is_paused"
                        class="absolute inline-flex size-full rounded-full bg-current opacity-60 motion-safe:animate-ping"
                    ></span>
                    <span class="relative inline-flex size-1.5 rounded-full bg-current"></span>
                </span>
                {{ pauseStore.is_paused ? t('welcome.paused') : t('welcome.listening', { address: '127.0.0.1:9191' }) }}
            </span>
        </div>

        <div class="ld-home-big mt-10 flex w-full items-center gap-3 font-mono">
            <span class="min-w-0 select-text"
                ><span class="text-base-content">ds</span><span class="text-base-content/35">(</span
                ><span class="text-[color-mix(in_oklab,var(--color-success)_70%,var(--color-base-content))]"
                    >'hello'</span
                ><span class="text-base-content/35">);</span
                ><span
                    aria-hidden="true"
                    class="ld-home-caret"
                ></span
            ></span>
            <button
                type="button"
                class="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-base-content/30 transition-colors hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                :aria-label="t('welcome.copy')"
                :title="t('welcome.copy')"
                @click="copy(SNIPPET)"
            >
                <ClipboardDocumentIcon class="size-5" />
            </button>
        </div>

        <h1 class="mt-6 text-base font-semibold text-base-content">
            {{ t(seenDump ? 'welcome.ready_title' : 'welcome.title') }}
        </h1>
        <p class="mt-1 text-sm text-base-content/55">
            {{ t(seenDump ? 'welcome.ready_subtitle' : 'welcome.subtitle') }}
        </p>

        <div
            v-if="!seenDump"
            class="mt-6"
        >
            <div class="mb-1.5 text-ld-xs text-base-content/45">{{ t('welcome.install') }}</div>
            <div
                class="flex items-center gap-3 rounded-lg border border-base-content/10 bg-base-100/70 py-1.5 pl-4 pr-1.5 font-mono text-sm"
            >
                <span class="min-w-0 flex-1 truncate text-base-content/85">{{ INSTALL }}</span>
                <button
                    type="button"
                    class="grid place-items-center size-7 shrink-0 rounded-md text-base-content/50 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :aria-label="t('welcome.copy')"
                    :title="t('welcome.copy')"
                    @click="copy(INSTALL)"
                >
                    <ClipboardDocumentIcon class="size-4" />
                </button>
            </div>
        </div>

        <div class="mt-6 flex flex-wrap items-center gap-2">
            <a
                href="https://laradumps.dev"
                class="btn btn-sm"
            >
                <BookOpenIcon class="size-4" />
                {{ t('welcome.documentation') }}
            </a>
        </div>
    </div>
</template>

<style scoped>
.ld-home-big {
    font-size: clamp(2rem, 6vw, 3.5rem);
    font-weight: 500;
    line-height: 1.05;
    letter-spacing: -0.04em;
}
.ld-home-caret {
    display: inline-block;
    width: 0.5ch;
    height: 0.9em;
    margin-inline-start: 2px;
    vertical-align: -0.08em;
    background-color: #fdbe16;
    animation: ld-home-blink 1.1s steps(2) infinite;
}
@keyframes ld-home-blink {
    50% {
        opacity: 0;
    }
}
@media (prefers-reduced-motion: reduce) {
    .ld-home-caret {
        animation: none;
    }
}
</style>
