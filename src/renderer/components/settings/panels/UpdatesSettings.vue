<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    ArrowDownTrayIcon,
    ArrowPathIcon,
    CheckCircleIcon,
    ChevronDownIcon,
    ExclamationTriangleIcon
} from '@heroicons/vue/24/outline';
import BetaBadge from '@/components/app/BetaBadge.vue';
import SelectInput from '@/components/common/SelectInput.vue';
import SettingsRow from '../SettingsRow.vue';
import { useUpdater } from '@/composables/useUpdater';
import { useSettingsStore } from '@ui/stores/settings';
import { useSettingsSave } from '@/composables/useSettingsSave';
import { COMPOSER_DOWNGRADE_COMMAND } from '../../../../shared/update-channel';

const { t } = useI18n({ useScope: 'global' });
const settingsStore = useSettingsStore();
const { save } = useSettingsSave();

const {
    status,
    actionMode,
    progress,
    formattedTransfer,
    errorMessage,
    lastCheckedAt,
    yamlBackupCount,
    restoreConfirmOpen,
    isPrerelease,
    isBeta,
    targetVersion,
    releaseNotesHtml,
    hasReleaseNotes,
    usesMacDmg,
    isBusy,
    checkForUpdates,
    toggleBetaChannel,
    startRestore4x,
    downloadUpdate,
    installUpdate,
    openReleases,
    openExternalUrl,
    copyComposerDowngrade,
    copyDiagnostics,
    refreshYamlBackupCount,
    restoreYamlBackups
} = useUpdater();

const showReleaseNotes = ref(false);

watch(targetVersion, () => {
    showReleaseNotes.value = false;
});

onMounted(() => {
    void refreshYamlBackupCount();
});

const channelLabel = computed(() =>
    isBeta.value ? t('settings.updates.channel_beta') : t('settings.updates.channel_stable')
);

const lastCheckedLabel = computed(() => {
    if (!lastCheckedAt.value) return '';
    return t('settings.updates.last_checked', {
        time: lastCheckedAt.value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
});

const headline = computed(() => {
    if (status.value === 'checking') {
        return actionMode.value === 'restore4x'
            ? t('settings.restore_v4.checking')
            : t('settings.beta_channel.checking');
    }
    if (status.value === 'downloading') {
        return t('settings.updates.downloading_version', { version: targetVersion.value || '…' });
    }
    if (status.value === 'ready') {
        return t('settings.updates.ready_title', { version: targetVersion.value || '…' });
    }
    if (status.value === 'available') {
        return t('settings.updates.available_title', { version: targetVersion.value || '…' });
    }
    if (status.value === 'error') {
        return t('settings.updates.error_title');
    }
    if (status.value === 'up_to_date') {
        return t('settings.updates.up_to_date_title');
    }
    return t('settings.updates.idle_title');
});

const subtitle = computed(() => {
    if (status.value === 'checking') {
        return actionMode.value === 'restore4x'
            ? t('settings.restore_v4.restoring_hint')
            : t('settings.updates.checking_hint', { channel: channelLabel.value });
    }
    if (status.value === 'downloading') {
        return usesMacDmg.value ? t('settings.updates.downloading_dmg_hint') : t('settings.updates.downloading_hint');
    }
    if (status.value === 'ready') {
        return usesMacDmg.value ? t('settings.updates.mac_dmg_ready_hint') : t('settings.updates.ready_hint');
    }
    if (status.value === 'available') {
        return t('settings.updates.available_hint');
    }
    if (status.value === 'error') {
        return errorMessage.value || t('settings.updates.unknown_error');
    }
    if (status.value === 'up_to_date') {
        return lastCheckedLabel.value || t('settings.beta_channel.up_to_date');
    }
    return lastCheckedLabel.value || t('settings.updates.idle_hint');
});

const statusTone = computed(() => {
    if (status.value === 'error') return 'text-error';
    if (status.value === 'ready' || status.value === 'up_to_date') return 'text-success';
    if (status.value === 'available' || status.value === 'downloading' || status.value === 'checking')
        return 'text-warning';
    return 'text-base-content/50';
});

const dotTone = computed(() => {
    if (status.value === 'error') return 'bg-error';
    if (status.value === 'ready' || status.value === 'up_to_date') return 'bg-success';
    if (status.value === 'available' || status.value === 'downloading' || status.value === 'checking') {
        return 'bg-warning animate-pulse';
    }
    return 'bg-base-content/35';
});

const onToggleBeta = (event: Event) => {
    const checked = (event.target as HTMLInputElement).checked;
    void toggleBetaChannel(checked);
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
    <div class="flex flex-col gap-4">
        <div
            class="rounded-[0.625rem] bg-base-200 px-4 py-3.5 border flex flex-col gap-3"
            :class="status === 'error' ? 'border-error/30' : 'border-base-content/8'"
        >
            <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0 flex-1">
                    <div
                        class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-100/70 border border-base-content/8"
                    >
                        <ExclamationTriangleIcon
                            v-if="status === 'error'"
                            class="size-4"
                            :class="statusTone"
                        />
                        <CheckCircleIcon
                            v-else-if="status === 'ready' || status === 'up_to_date'"
                            class="size-4"
                            :class="statusTone"
                        />
                        <ArrowPathIcon
                            v-else-if="status === 'checking'"
                            class="size-4 animate-spin"
                            :class="statusTone"
                        />
                        <ArrowDownTrayIcon
                            v-else
                            class="size-4"
                            :class="statusTone"
                        />
                    </div>

                    <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2 text-ld-xs text-base-content/55">
                            <span
                                class="inline-block size-1.5 rounded-full shrink-0"
                                :class="dotTone"
                            ></span>
                            <span class="font-mono text-base-content/75">
                                v{{ settingsStore.settings.version ?? '-' }}
                            </span>
                            <span
                                class="rounded bg-base-content/8 px-1.5 py-0.5 text-[10px] font-medium text-base-content/70"
                            >
                                {{ channelLabel }}
                            </span>
                            <BetaBadge variant="inline" />
                        </div>

                        <p class="mt-1 text-ld-md font-semibold text-base-content">
                            {{ headline }}
                        </p>
                        <p
                            class="mt-0.5 text-ld-xs leading-snug break-words"
                            :class="status === 'error' ? 'text-error' : 'text-base-content/60'"
                        >
                            {{ subtitle }}
                        </p>
                    </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                    <button
                        v-if="status === 'error'"
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/12"
                        @click="openReleases()"
                    >
                        {{ $t('settings.updates.open_releases') }}
                    </button>

                    <button
                        v-if="status === 'ready'"
                        type="button"
                        class="btn btn-xs btn-primary"
                        @click="installUpdate()"
                    >
                        {{ $t('app_update_info.install_now') }}
                    </button>

                    <button
                        v-else-if="status === 'available'"
                        type="button"
                        class="btn btn-xs btn-primary"
                        @click="downloadUpdate()"
                    >
                        {{ $t('app_update_info.download_install') }}
                    </button>

                    <button
                        v-else-if="status === 'error'"
                        type="button"
                        class="btn btn-xs btn-primary"
                        @click="checkForUpdates()"
                    >
                        {{ $t('settings.updates.retry') }}
                    </button>

                    <button
                        v-else
                        type="button"
                        class="btn btn-xs"
                        :disabled="isBusy"
                        @click="checkForUpdates()"
                    >
                        {{
                            status === 'checking'
                                ? $t('settings.beta_channel.checking')
                                : status === 'downloading'
                                  ? $t('app_update_info.downloading')
                                  : $t('settings.check_for_updates')
                        }}
                    </button>
                </div>
            </div>

            <div
                v-if="status === 'downloading'"
                class="flex flex-col gap-1.5 pt-1"
            >
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-base-content/10">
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
                v-if="hasReleaseNotes"
                class="border-t border-base-content/8 pt-2.5 flex flex-col gap-2"
            >
                <button
                    type="button"
                    class="inline-flex items-center justify-between w-full text-left text-ld-xs font-medium text-base-content/75 hover:text-base-content cursor-pointer"
                    :aria-expanded="showReleaseNotes"
                    @click="showReleaseNotes = !showReleaseNotes"
                >
                    <span>
                        {{ $t('app_update_info.whats_new') }}
                        <span
                            v-if="targetVersion"
                            class="font-mono text-base-content/50"
                        >
                            ({{ targetVersion }})
                        </span>
                    </span>
                    <ChevronDownIcon
                        class="size-3.5 transition-transform duration-150"
                        :class="{ 'rotate-180': showReleaseNotes }"
                    />
                </button>

                <div
                    v-if="showReleaseNotes"
                    class="ld-release-notes max-h-48 overflow-y-auto rounded-lg bg-base-100/60 border border-base-content/8 px-3 py-2 text-ld-xs text-base-content/80"
                    v-html="releaseNotesHtml"
                    @click="onNotesClick"
                ></div>
            </div>
        </div>

        <div>
            <SettingsRow
                :label="$t('settings.check_for_updates')"
                :hint="$t('settings.updates.download_mode_hint')"
            >
                <div class="w-52 max-w-full">
                    <SelectInput
                        v-model="settingsStore.settings.check_for_updates"
                        @change="save()"
                    >
                        <option
                            v-for="(value, key) in settingsStore.checkForUpdateOptions"
                            :key="key"
                            :value="key"
                        >
                            {{ value }}
                        </option>
                    </SelectInput>
                </div>
            </SettingsRow>

            <SettingsRow :hint="$t('settings.beta_channel.hint')">
                <template #label>
                    <div class="flex items-center gap-2">
                        <span>{{ $t('settings.beta_channel.title') }}</span>
                        <BetaBadge variant="inline" />
                    </div>
                </template>
                <div class="flex items-center gap-2.5">
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/12"
                        @click="copyDiagnostics()"
                    >
                        {{ $t('settings.updates.copy_build_info') }}
                    </button>
                    <input
                        v-if="!isPrerelease"
                        type="checkbox"
                        class="toggle toggle-sm toggle-warning"
                        :aria-label="$t('settings.beta_channel.toggle')"
                        :checked="settingsStore.settings.beta_channel"
                        @change="onToggleBeta"
                    />
                </div>
            </SettingsRow>

            <SettingsRow
                :label="$t('settings.restore_v4.title')"
                :hint="$t('settings.restore_v4.hint')"
            >
                <button
                    type="button"
                    class="btn btn-xs btn-outline"
                    :disabled="isBusy"
                    data-testid="restore-v4-button"
                    @click="restoreConfirmOpen = !restoreConfirmOpen"
                >
                    {{ restoreConfirmOpen ? $t('settings.cancel') : `${$t('settings.restore_v4.action')}…` }}
                </button>
            </SettingsRow>

            <div
                v-if="restoreConfirmOpen || yamlBackupCount > 0"
                class="mt-2 rounded-[0.625rem] bg-base-200 px-4 py-3 border border-base-content/8 flex flex-col gap-3 text-ld-xs"
            >
                <div
                    v-if="restoreConfirmOpen"
                    class="flex flex-wrap items-center justify-between gap-2"
                >
                    <span class="text-base-content/80">
                        {{ $t('settings.updates.restore_confirm_prompt') }}
                    </span>
                    <div class="flex items-center gap-2">
                        <button
                            type="button"
                            class="btn btn-xs btn-ghost"
                            @click="restoreConfirmOpen = false"
                        >
                            {{ $t('settings.cancel') }}
                        </button>
                        <button
                            type="button"
                            class="btn btn-xs btn-warning"
                            :disabled="isBusy"
                            data-testid="confirm-restore-v4-button"
                            @click="startRestore4x()"
                        >
                            {{ $t('settings.updates.confirm_restore_4x') }}
                        </button>
                    </div>
                </div>

                <div
                    v-if="yamlBackupCount > 0"
                    class="flex flex-wrap items-center justify-between gap-2"
                >
                    <span class="text-base-content/60">
                        {{ $t('settings.updates.yaml_backups_found', { count: yamlBackupCount }) }}
                    </span>
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/15"
                        @click="restoreYamlBackups()"
                    >
                        {{ $t('settings.restore_v4.restore_backups', { count: yamlBackupCount }) }}
                    </button>
                </div>

                <div
                    v-if="restoreConfirmOpen"
                    class="flex flex-col gap-1.5 pt-1 border-t border-base-content/8"
                >
                    <span class="text-base-content/55">{{ $t('settings.beta_channel.composer_hint') }}</span>
                    <div class="flex items-center gap-2">
                        <code
                            class="flex-1 truncate rounded bg-base-100/70 px-2.5 py-1.5 font-mono text-[0.7rem] text-base-content/85 select-all"
                            >{{ COMPOSER_DOWNGRADE_COMMAND }}</code
                        >
                        <button
                            type="button"
                            class="btn btn-xs shrink-0"
                            @click="copyComposerDowngrade()"
                        >
                            {{ $t('copy') }}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.ld-release-notes :deep(h1),
.ld-release-notes :deep(h2),
.ld-release-notes :deep(h3) {
    font-size: 0.75rem;
    font-weight: 600;
    margin-top: 0.5rem;
    margin-bottom: 0.25rem;
}

.ld-release-notes :deep(h1:first-child),
.ld-release-notes :deep(h2:first-child),
.ld-release-notes :deep(h3:first-child) {
    margin-top: 0;
}

.ld-release-notes :deep(ul),
.ld-release-notes :deep(ol) {
    padding-left: 1rem;
    margin: 0.25rem 0;
    list-style-type: disc;
}

.ld-release-notes :deep(a) {
    text-decoration: underline;
}
</style>
