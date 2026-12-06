<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { UpdateInfo } from 'electron-updater';
import { useSettingsStore } from '@ui/stores/settings';
import { useToastStore } from '@ui/stores/toast';
import { useI18nStore } from '@/store/i18n';
import { useSettingsSave } from '@/composables/useSettingsSave';
import BetaBadge from '@/components/app/BetaBadge.vue';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';
import { appPlatform } from '../../../../shared/platform';
import {
    COMPOSER_DOWNGRADE_COMMAND,
    isBetaChannelActive,
    isPrereleaseVersion
} from '../../../../shared/update-channel';
import type { DownloadInfo } from '@/types/Updater';

const settingsStore = useSettingsStore();
const localeStore = useI18nStore();
const toast = useToastStore();
const { locale, t } = useI18n({ useScope: 'global' });
const { save } = useSettingsSave();

const isMac = appPlatform === 'darwin';
const isPrerelease = computed(() => isPrereleaseVersion(settingsStore.settings.version));
const isBeta = computed(() => isBetaChannelActive(settingsStore.settings.version, settingsStore.settings.beta_channel));

const checking = ref(false);
const restoring = ref(false);
const previousBetaChannel = ref(false);
const statusMessage = ref('');
const errorMessage = ref('');
const downloadedVersion = ref('');
const yamlBackupCount = ref(0);

const saveLanguage = async () => {
    localeStore.set(settingsStore.settings.language);
    locale.value = localeStore.value;
    await save();
};

const saveAutoLaunch = async () => {
    window.ipcRenderer.send('set-auto-launch', { value: settingsStore.settings.auto_launch });
    await save();
};

const toggleBetaChannel = async () => {
    statusMessage.value = '';
    errorMessage.value = '';
    await save();
};

const checkBetaUpdates = () => {
    checking.value = true;
    restoring.value = false;
    statusMessage.value = '';
    errorMessage.value = '';
    downloadedVersion.value = '';
    window.ipcRenderer.send('main:check-for-updates', {
        beta: true,
        restore4x: false
    });
};

const restoreFour = async () => {
    previousBetaChannel.value = settingsStore.settings.beta_channel;
    checking.value = true;
    restoring.value = true;
    statusMessage.value = '';
    errorMessage.value = '';
    downloadedVersion.value = '';

    settingsStore.settings.beta_channel = false;
    await save();

    window.ipcRenderer.send('main:check-for-updates', {
        beta: false,
        restore4x: true
    });
};

const installUpdate = () => {
    window.ipcRenderer.send('main:install-update');
};

const copyComposerDowngrade = async () => {
    await navigator.clipboard.writeText(COMPOSER_DOWNGRADE_COMMAND);
    toast.show(t('copied'), 'success');
};

const restoreYamlBackups = async () => {
    const result = (await window.ipcRenderer.invoke('storage.restore-yaml-backups')) as { restored?: number };
    const restored = Number(result?.restored ?? 0);
    yamlBackupCount.value = 0;
    if (restored > 0) {
        toast.show(t('settings.restore_v4.backups_restored', { count: restored }), 'success');
    }
};

const revertBetaOnAbort = async () => {
    if (!restoring.value) return;
    restoring.value = false;
    settingsStore.settings.beta_channel = previousBetaChannel.value;
    await save();
};

const onUpdateAvailable = (_event: unknown, info: UpdateInfo) => {
    checking.value = false;
    errorMessage.value = '';
    statusMessage.value = t('settings.beta_channel.update_available', { version: info?.version ?? '' });
};

const onDownloadProgress = (_event: unknown, args: DownloadInfo) => {
    if (!checking.value && !restoring.value && !settingsStore.updateDownloading) return;
    let percent = Number(args?.percent ?? 0);
    if (percent > 0 && percent <= 1) percent *= 100;
    const version = settingsStore.latestVersion || '4.x';
    statusMessage.value = t('settings.beta_channel.downloading', {
        version,
        progress: Math.round(percent)
    });
};

const onUpdateDownloaded = (_event: unknown, info: UpdateInfo) => {
    checking.value = false;
    errorMessage.value = '';
    downloadedVersion.value = String(info?.version ?? settingsStore.latestVersion ?? '');
    statusMessage.value = t('settings.beta_channel.ready_to_install', { version: downloadedVersion.value });
};

const onUpdateNotAvailable = () => {
    checking.value = false;
    errorMessage.value = '';
    statusMessage.value = t('settings.beta_channel.up_to_date');
    void revertBetaOnAbort();
};

const onUpdaterError = (_event: unknown, message: string) => {
    checking.value = false;
    statusMessage.value = '';
    errorMessage.value = message;
    void revertBetaOnAbort();
};

onMounted(async () => {
    window.ipcRenderer.on('autoUpdater:update-available', onUpdateAvailable);
    window.ipcRenderer.on('autoUpdater:download-progress', onDownloadProgress);
    window.ipcRenderer.on('autoUpdater:update-downloaded', onUpdateDownloaded);
    window.ipcRenderer.on('autoUpdater:update-not-available', onUpdateNotAvailable);
    window.ipcRenderer.on('autoUpdater:error', onUpdaterError);

    try {
        const res = (await window.ipcRenderer.invoke('storage.yaml-backups-count')) as { count?: number };
        yamlBackupCount.value = Number(res?.count ?? 0);
    } catch {}
});

onUnmounted(() => {
    window.ipcRenderer.removeListener('autoUpdater:update-available', onUpdateAvailable);
    window.ipcRenderer.removeListener('autoUpdater:download-progress', onDownloadProgress);
    window.ipcRenderer.removeListener('autoUpdater:update-downloaded', onUpdateDownloaded);
    window.ipcRenderer.removeListener('autoUpdater:update-not-available', onUpdateNotAvailable);
    window.ipcRenderer.removeListener('autoUpdater:error', onUpdaterError);
});
</script>

<template>
    <div class="flex flex-col gap-4">
        <div>
            <SettingsRow :label="$t('settings.app_version')">
                <div class="flex items-center gap-2">
                    <span class="text-sm text-base-content/60">{{ settingsStore.settings.version ?? '-' }}</span>
                    <BetaBadge variant="inline" />
                </div>
            </SettingsRow>

            <SettingsRow :label="$t('settings.language')">
                <div class="w-52 max-w-full">
                    <SelectInput
                        v-model="settingsStore.settings.language"
                        @change="saveLanguage()"
                    >
                        <option
                            v-for="(value, key) in settingsStore.languageOptions"
                            :value="key"
                        >
                            {{ value }}
                        </option>
                    </SelectInput>
                </div>
            </SettingsRow>

            <SettingsRow :label="$t('settings.check_for_updates')">
                <div class="w-52 max-w-full">
                    <SelectInput
                        v-model="settingsStore.settings.check_for_updates"
                        @change="save()"
                    >
                        <option
                            v-for="(value, key) in settingsStore.checkForUpdateOptions"
                            :value="key"
                        >
                            {{ value }}
                        </option>
                    </SelectInput>
                </div>
            </SettingsRow>

            <SettingsRow :label="$t('settings.auto_launch')">
                <div class="w-52 max-w-full">
                    <SelectInput
                        v-model="settingsStore.settings.auto_launch"
                        @change="saveAutoLaunch()"
                    >
                        <option
                            v-for="(value, key) in settingsStore.autoLaunchOptions"
                            :value="key"
                        >
                            {{ value }}
                        </option>
                    </SelectInput>
                </div>
            </SettingsRow>

            <SettingsRow
                v-if="isMac"
                :label="$t('settings.menu_bar_mode')"
                :hint="$t('settings.menu_bar_mode_hint')"
            >
                <input
                    type="checkbox"
                    class="toggle toggle-primary"
                    :aria-label="$t('settings.menu_bar_mode')"
                    v-model="settingsStore.settings.menu_bar_mode"
                    @change="save()"
                />
            </SettingsRow>
        </div>

        <div>
            <SettingsRow :hint="$t('settings.beta_channel.hint')">
                <template #label>
                    <div class="flex items-center gap-2">
                        <span>{{ $t('settings.beta_channel.title') }}</span>
                        <BetaBadge variant="inline" />
                    </div>
                </template>
                <div class="flex items-center gap-3">
                    <button
                        v-if="isBeta"
                        type="button"
                        class="btn btn-xs"
                        :disabled="checking"
                        @click="checkBetaUpdates()"
                    >
                        {{
                            checking && !restoring
                                ? $t('settings.beta_channel.checking')
                                : $t('settings.beta_channel.check_updates')
                        }}
                    </button>
                    <input
                        v-if="!isPrerelease"
                        type="checkbox"
                        class="toggle toggle-sm toggle-warning"
                        :aria-label="$t('settings.beta_channel.toggle')"
                        v-model="settingsStore.settings.beta_channel"
                        @change="toggleBetaChannel()"
                    />
                </div>
            </SettingsRow>

            <SettingsRow
                :label="$t('settings.restore_v4.title')"
                :hint="$t('settings.restore_v4.hint')"
            >
                <div class="flex flex-wrap items-center gap-2">
                    <button
                        v-if="downloadedVersion"
                        type="button"
                        class="btn btn-xs btn-primary"
                        @click="installUpdate()"
                    >
                        {{ $t('settings.beta_channel.install_restart') }}
                    </button>
                    <button
                        type="button"
                        class="btn btn-xs btn-outline"
                        :disabled="checking"
                        data-testid="restore-v4-button"
                        @click="restoreFour()"
                    >
                        {{
                            checking && restoring
                                ? $t('settings.restore_v4.checking')
                                : $t('settings.restore_v4.action')
                        }}
                    </button>
                </div>
            </SettingsRow>

            <div
                v-if="statusMessage || errorMessage || yamlBackupCount > 0 || isBeta"
                class="mt-2 rounded-[0.625rem] bg-base-200 px-4 py-3 flex flex-col gap-2.5 text-ld-xs"
            >
                <p
                    v-if="statusMessage"
                    class="text-base-content/75"
                >
                    {{ statusMessage }}
                </p>
                <p
                    v-if="errorMessage"
                    class="text-error"
                >
                    {{ errorMessage }}
                </p>

                <div
                    v-if="yamlBackupCount > 0"
                    class="flex flex-wrap items-center justify-between gap-2"
                >
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/15"
                        @click="restoreYamlBackups()"
                    >
                        {{ $t('settings.restore_v4.restore_backups', { count: yamlBackupCount }) }}
                    </button>
                </div>

                <div
                    v-if="isBeta || restoring || downloadedVersion || yamlBackupCount > 0"
                    class="flex flex-col gap-1.5"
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
