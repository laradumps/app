import { computed, ref } from 'vue';
import type { UpdateInfo } from 'electron-updater';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@ui/stores/settings';
import { useToastStore } from '@ui/stores/toast';
import { useSettingsSave } from '@/composables/useSettingsSave';
import { appPlatform } from '../../shared/platform';
import {
    COMPOSER_DOWNGRADE_COMMAND,
    isBetaChannelActive,
    isPrereleaseVersion,
    shouldUseDmgForMacUpdate
} from '../../shared/update-channel';
import {
    buildUpdateDiagnostics,
    formatUpdateBytes,
    GITHUB_RELEASES_URL,
    normalizeDownloadProgress,
    type UpdateActionMode,
    type UpdateStatus
} from '../../shared/update-helper';
import { formatReleaseNotesHtml } from '@/utils/releaseNotes';

const status = ref<UpdateStatus>('idle');
const actionMode = ref<UpdateActionMode>('normal');
const updateInfo = ref<Partial<UpdateInfo>>({});
const progress = ref(0);
const transferredBytes = ref(0);
const totalBytes = ref(0);
const errorMessage = ref('');
const downloadFailed = ref(false);
const lastCheckedAt = ref<Date | null>(null);
const toastDismissed = ref(false);
const yamlBackupCount = ref(0);
const restoreConfirmOpen = ref(false);
const previousBetaChannel = ref(false);

let listenersBound = false;

export function useUpdater() {
    const settingsStore = useSettingsStore();
    const toast = useToastStore();
    const { save } = useSettingsSave();
    const { t } = useI18n({ useScope: 'global' });

    const isMac = appPlatform === 'darwin';

    const isPrerelease = computed(() => isPrereleaseVersion(settingsStore.settings.version));

    const isBeta = computed(() =>
        isBetaChannelActive(settingsStore.settings.version, settingsStore.settings.beta_channel)
    );

    const isAutoInstallMode = computed(() => settingsStore.settings.check_for_updates !== 'manual_download');

    const targetVersion = computed(() => String(updateInfo.value?.version ?? settingsStore.latestVersion ?? '').trim());

    const releaseNotesHtml = computed(() => formatReleaseNotesHtml(updateInfo.value?.releaseNotes));

    const hasReleaseNotes = computed(() => releaseNotesHtml.value.length > 0);

    const usesMacDmg = computed(() => isMac && shouldUseDmgForMacUpdate(targetVersion.value));

    const hasPendingUpdate = computed(() => status.value === 'available' || status.value === 'ready');

    const isBusy = computed(() => status.value === 'checking' || status.value === 'downloading');

    const formattedTransfer = computed(() => {
        if (totalBytes.value <= 0) return '';
        return `${formatUpdateBytes(transferredBytes.value)} / ${formatUpdateBytes(totalBytes.value)}`;
    });

    const showFloatingToast = computed(() => {
        if (toastDismissed.value) return false;
        if (status.value === 'available' || status.value === 'downloading' || status.value === 'ready') {
            return true;
        }
        return status.value === 'error' && downloadFailed.value;
    });

    const revertBetaOnAbort = async () => {
        if (actionMode.value !== 'restore4x') return;
        actionMode.value = 'normal';
        settingsStore.settings.beta_channel = previousBetaChannel.value;
        await save();
    };

    const downloadUpdate = () => {
        status.value = 'downloading';
        errorMessage.value = '';
        downloadFailed.value = false;
        progress.value = 0;
        transferredBytes.value = 0;
        totalBytes.value = 0;
        toastDismissed.value = false;
        settingsStore.setUpdateDownloading(true);
        window.ipcRenderer.send('main:download-update');
    };

    const checkForUpdates = (options?: { beta?: boolean; restore4x?: boolean }) => {
        if (status.value === 'downloading') return;
        const restore4x = Boolean(options?.restore4x);
        const beta = restore4x ? false : (options?.beta ?? isBeta.value);

        actionMode.value = restore4x ? 'restore4x' : beta ? 'beta' : 'normal';
        status.value = 'checking';
        errorMessage.value = '';
        downloadFailed.value = false;
        progress.value = 0;
        transferredBytes.value = 0;
        totalBytes.value = 0;

        window.ipcRenderer.send('main:check-for-updates', {
            beta,
            restore4x
        });
    };

    const toggleBetaChannel = async (enabled: boolean) => {
        settingsStore.settings.beta_channel = enabled;
        restoreConfirmOpen.value = false;
        await save();

        if (enabled) {
            checkForUpdates({ beta: true });
        } else if (status.value === 'up_to_date' || status.value === 'error') {
            status.value = 'idle';
            errorMessage.value = '';
        }
    };

    const startRestore4x = async () => {
        if (isBusy.value) return;
        previousBetaChannel.value = settingsStore.settings.beta_channel;
        restoreConfirmOpen.value = false;
        settingsStore.settings.beta_channel = false;
        await save();
        checkForUpdates({ beta: false, restore4x: true });
    };

    const installUpdate = () => {
        window.ipcRenderer.send('main:install-update');
    };

    const retryLastAction = () => {
        if (targetVersion.value && downloadFailed.value) {
            downloadUpdate();
            return;
        }
        if (actionMode.value === 'restore4x') {
            void startRestore4x();
            return;
        }
        checkForUpdates({ beta: actionMode.value === 'beta' || isBeta.value });
    };

    const dismissToast = () => {
        toastDismissed.value = true;
        if (status.value === 'error') {
            downloadFailed.value = false;
        }
    };

    const reopenToast = () => {
        toastDismissed.value = false;
    };

    const openReleases = () => {
        window.ipcRenderer.send('main:openLink', GITHUB_RELEASES_URL);
    };

    const openExternalUrl = (url: string) => {
        window.ipcRenderer.send('main:openLink', url);
    };

    const copyComposerDowngrade = async () => {
        await navigator.clipboard.writeText(COMPOSER_DOWNGRADE_COMMAND);
        toast.show(t('copied'), 'success');
    };

    const copyDiagnostics = async () => {
        const report = buildUpdateDiagnostics({
            appVersion: settingsStore.settings.version,
            platform: appPlatform,
            channel: isBeta.value ? 'beta' : 'latest',
            status: status.value,
            targetVersion: targetVersion.value || null,
            error: errorMessage.value || null
        });
        await navigator.clipboard.writeText(report);
        toast.show(t('copied'), 'success');
    };

    const refreshYamlBackupCount = async () => {
        try {
            const res = (await window.ipcRenderer.invoke('storage.yaml-backups-count')) as { count?: number };
            yamlBackupCount.value = Number(res?.count ?? 0);
        } catch {}
    };

    const restoreYamlBackups = async () => {
        try {
            const result = (await window.ipcRenderer.invoke('storage.restore-yaml-backups')) as { restored?: number };
            const restored = Number(result?.restored ?? 0);
            yamlBackupCount.value = 0;
            if (restored > 0) {
                toast.show(t('settings.restore_v4.backups_restored', { count: restored }), 'success');
            }
        } catch {}
    };

    const onCheckingForUpdate = () => {
        if (status.value !== 'downloading') {
            status.value = 'checking';
            errorMessage.value = '';
        }
    };

    const onUpdateAvailable = (_event: unknown, info: UpdateInfo) => {
        lastCheckedAt.value = new Date();
        updateInfo.value = info ?? {};
        errorMessage.value = '';
        downloadFailed.value = false;
        toastDismissed.value = false;
        settingsStore.setUpdateAvailable(info?.version);

        if (isAutoInstallMode.value || actionMode.value === 'restore4x') {
            downloadUpdate();
            return;
        }

        status.value = 'available';
    };

    const onDownloadProgress = (_event: unknown, raw: unknown) => {
        const normalized = normalizeDownloadProgress(raw);
        status.value = 'downloading';
        progress.value = normalized.percent;
        transferredBytes.value = normalized.transferredBytes;
        totalBytes.value = normalized.totalBytes;
        settingsStore.setUpdateProgress(normalized.percent);
    };

    const onUpdateDownloaded = (_event: unknown, info: UpdateInfo) => {
        lastCheckedAt.value = new Date();
        updateInfo.value = info ?? updateInfo.value;
        errorMessage.value = '';
        downloadFailed.value = false;
        progress.value = 100;
        status.value = 'ready';
        actionMode.value = 'normal';
        toastDismissed.value = false;

        if (info?.version || !settingsStore.updateAvailable) {
            settingsStore.setUpdateAvailable(info?.version ?? targetVersion.value);
        }
        settingsStore.setUpdateDownloaded(true);
    };

    const onUpdateNotAvailable = () => {
        lastCheckedAt.value = new Date();
        status.value = 'up_to_date';
        errorMessage.value = '';
        downloadFailed.value = false;
        settingsStore.setUpdateDownloading(false);
        void revertBetaOnAbort();
    };

    const onManualDownload = () => {
        status.value = 'available';
        settingsStore.setUpdateDownloading(false);
    };

    const onError = (_event: unknown, message: string) => {
        lastCheckedAt.value = new Date();
        downloadFailed.value = status.value === 'downloading' || status.value === 'ready';
        status.value = 'error';
        errorMessage.value = String(message || t('settings.updates.unknown_error'));
        settingsStore.setUpdateDownloading(false);
        void revertBetaOnAbort();
    };

    const initUpdater = () => {
        if (listenersBound) return;
        listenersBound = true;

        window.ipcRenderer.on('autoUpdater:checking-for-update', onCheckingForUpdate);
        window.ipcRenderer.on('autoUpdater:update-available', onUpdateAvailable);
        window.ipcRenderer.on('autoUpdater:download-progress', onDownloadProgress);
        window.ipcRenderer.on('autoUpdater:update-downloaded', onUpdateDownloaded);
        window.ipcRenderer.on('autoUpdater:update-not-available', onUpdateNotAvailable);
        window.ipcRenderer.on('autoUpdater:error', onError);
        window.ipcRenderer.on('autoUpdater:manual-download', onManualDownload);
    };

    return {
        status,
        actionMode,
        updateInfo,
        progress,
        transferredBytes,
        totalBytes,
        formattedTransfer,
        errorMessage,
        downloadFailed,
        lastCheckedAt,
        toastDismissed,
        yamlBackupCount,
        restoreConfirmOpen,
        isMac,
        isPrerelease,
        isBeta,
        isAutoInstallMode,
        targetVersion,
        releaseNotesHtml,
        hasReleaseNotes,
        usesMacDmg,
        hasPendingUpdate,
        isBusy,
        showFloatingToast,
        initUpdater,
        checkForUpdates,
        toggleBetaChannel,
        startRestore4x,
        downloadUpdate,
        installUpdate,
        retryLastAction,
        dismissToast,
        reopenToast,
        openReleases,
        openExternalUrl,
        copyComposerDowngrade,
        copyDiagnostics,
        refreshYamlBackupCount,
        restoreYamlBackups
    };
}
