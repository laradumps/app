<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDownTrayIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/solid';
import { ChevronDownIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import BetaBadge from '@/components/app/BetaBadge.vue';
import { useUpdater } from '@/composables/useUpdater';

const { t } = useI18n({ useScope: 'global' });

const {
    status,
    progress,
    formattedTransfer,
    errorMessage,
    isBeta,
    targetVersion,
    releaseNotesHtml,
    hasReleaseNotes,
    usesMacDmg,
    showFloatingToast,
    initUpdater,
    downloadUpdate,
    installUpdate,
    retryLastAction,
    dismissToast,
    openReleases,
    openExternalUrl
} = useUpdater();

const showReleaseNotes = ref(false);

watch(targetVersion, () => {
    showReleaseNotes.value = false;
});

onMounted(() => {
    initUpdater();
});

const title = computed(() => {
    if (status.value === 'ready') return t('app_update_info.update_downloaded');
    if (status.value === 'downloading') return t('app_update_info.downloading');
    if (status.value === 'error') return t('settings.updates.error_title');
    return t('app_update_info.update_available');
});

const message = computed(() => {
    if (status.value === 'ready') {
        return t('app_update_info.update_ready_message', { version: targetVersion.value || '…' });
    }
    if (status.value === 'downloading') {
        return targetVersion.value
            ? t('settings.updates.downloading_version', { version: targetVersion.value })
            : t('app_update_info.downloading');
    }
    if (status.value === 'error') {
        return errorMessage.value || t('settings.updates.unknown_error');
    }
    return t('app_update_info.update_available_message', { version: targetVersion.value || '…' });
});

const onClose = () => {
    showReleaseNotes.value = false;
    dismissToast();
};

const onNotesClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a');
    if (!anchor?.href) return;
    event.preventDefault();
    openExternalUrl(anchor.href);
};
</script>

<template>
    <Transition name="slide-up">
        <div
            v-if="showFloatingToast"
            class="fixed bottom-9 right-4 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-xl bg-base-200 border shadow-2xl text-base-content"
            :class="status === 'error' ? 'border-error/35' : 'border-base-content/15'"
        >
            <div class="flex items-start gap-3 p-3.5">
                <div
                    class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-base-100/70 border border-base-content/10"
                >
                    <ExclamationTriangleIcon
                        v-if="status === 'error'"
                        class="size-4 text-error"
                    />
                    <CheckCircleIcon
                        v-else-if="status === 'ready'"
                        class="size-4 text-success"
                    />
                    <ArrowDownTrayIcon
                        v-else
                        class="size-4 text-warning"
                    />
                </div>

                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-1.5 min-w-0">
                            <span class="font-semibold text-ld-md text-base-content truncate">{{ title }}</span>
                            <BetaBadge
                                v-if="isBeta"
                                variant="inline"
                            />
                        </div>
                        <button
                            type="button"
                            class="p-0.5 rounded text-base-content/45 hover:text-base-content hover:bg-base-content/10 cursor-pointer shrink-0"
                            :aria-label="$t('settings.close')"
                            @click="onClose"
                        >
                            <XMarkIcon class="size-3.5" />
                        </button>
                    </div>

                    <p
                        class="mt-1 text-ld-xs leading-snug break-words"
                        :class="status === 'error' ? 'text-error' : 'text-base-content/70'"
                    >
                        {{ message }}
                    </p>

                    <p
                        v-if="status === 'ready' && usesMacDmg"
                        class="mt-1 text-[11px] leading-snug text-base-content/55"
                    >
                        {{ $t('settings.updates.mac_dmg_ready_hint') }}
                    </p>

                    <div
                        v-if="status === 'downloading'"
                        class="mt-2.5 flex flex-col gap-1"
                    >
                        <div class="h-1.5 w-full overflow-hidden rounded-full bg-base-content/12">
                            <div
                                class="h-full rounded-full bg-warning transition-[width] duration-200"
                                :style="{ width: `${progress}%` }"
                            ></div>
                        </div>
                        <div class="flex items-center justify-between text-[11px] font-mono text-base-content/55">
                            <span>{{ formattedTransfer || $t('app_update_info.downloading') }}</span>
                            <span>{{ progress }}%</span>
                        </div>
                    </div>

                    <div
                        v-if="hasReleaseNotes && status !== 'error'"
                        class="mt-2"
                    >
                        <button
                            type="button"
                            class="inline-flex items-center gap-1 text-[11px] font-medium text-base-content/65 hover:text-base-content cursor-pointer"
                            :aria-expanded="showReleaseNotes"
                            @click="showReleaseNotes = !showReleaseNotes"
                        >
                            <span>{{ $t('app_update_info.whats_new') }}</span>
                            <ChevronDownIcon
                                class="size-3 transition-transform duration-150"
                                :class="{ 'rotate-180': showReleaseNotes }"
                            />
                        </button>

                        <div
                            v-if="showReleaseNotes"
                            class="ld-toast-notes mt-1.5 max-h-36 overflow-y-auto rounded-lg bg-base-100/70 border border-base-content/10 px-2.5 py-2 text-[11px] text-base-content/80"
                            v-html="releaseNotesHtml"
                            @click="onNotesClick"
                        ></div>
                    </div>

                    <div class="mt-3 flex items-center justify-end gap-2">
                        <template v-if="status === 'error'">
                            <button
                                type="button"
                                class="btn btn-xs btn-ghost"
                                @click="openReleases"
                            >
                                {{ $t('settings.updates.open_releases') }}
                            </button>
                            <button
                                type="button"
                                class="btn btn-xs btn-primary"
                                @click="retryLastAction"
                            >
                                {{ $t('settings.updates.retry') }}
                            </button>
                        </template>

                        <template v-else-if="status === 'ready'">
                            <button
                                type="button"
                                class="btn btn-xs btn-ghost"
                                @click="onClose"
                            >
                                {{ $t('app_update_info.not_now') }}
                            </button>
                            <button
                                type="button"
                                class="btn btn-xs btn-primary"
                                @click="installUpdate"
                            >
                                {{ $t('app_update_info.install_now') }}
                            </button>
                        </template>

                        <template v-else-if="status === 'available'">
                            <button
                                type="button"
                                class="btn btn-xs btn-ghost"
                                @click="onClose"
                            >
                                {{ $t('app_update_info.not_now') }}
                            </button>
                            <button
                                type="button"
                                class="btn btn-xs btn-primary"
                                @click="downloadUpdate"
                            >
                                {{ $t('app_update_info.download_install') }}
                            </button>
                        </template>
                    </div>
                </div>
            </div>
        </div>
    </Transition>
</template>

<style scoped>
.slide-up-enter-active,
.slide-up-leave-active {
    transition: all 0.2s ease-out;
}
.slide-up-enter-from {
    opacity: 0;
    transform: translateY(12px);
}
.slide-up-leave-to {
    opacity: 0;
    transform: translateY(12px);
}

.ld-toast-notes :deep(h1),
.ld-toast-notes :deep(h2),
.ld-toast-notes :deep(h3) {
    font-size: 0.7rem;
    font-weight: 600;
    margin-top: 0.4rem;
    margin-bottom: 0.2rem;
}

.ld-toast-notes :deep(h1:first-child),
.ld-toast-notes :deep(h2:first-child),
.ld-toast-notes :deep(h3:first-child) {
    margin-top: 0;
}

.ld-toast-notes :deep(ul),
.ld-toast-notes :deep(ol) {
    padding-left: 1rem;
    margin: 0.2rem 0;
    list-style-type: disc;
}

.ld-toast-notes :deep(a) {
    text-decoration: underline;
}
</style>
