<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@/store/settings';
import { useI18nStore } from '@/store/i18n';
import { useSettingsSave } from '@/composables/useSettingsSave';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';

const settingsStore = useSettingsStore();
const localeStore = useI18nStore();
const { locale, t } = useI18n({ useScope: 'global' });
const { save } = useSettingsSave();

const betaChecking = ref(false);
const betaStatus = ref('');
const betaError = ref('');
const copiedBetaCmd = ref(false);
const betaComposerCmd = 'composer require laradumps/laradumps:6.x-dev laradumps/laradumps-core:5.x-dev --dev -W';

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
    await save();
    if (settingsStore.settings.beta_channel) {
        await checkBetaNow();
    } else {
        betaStatus.value = '';
        betaError.value = '';
        window.ipcRenderer.send('main:check-for-updates', { beta: false });
    }
};

const checkBetaNow = async () => {
    settingsStore.settings.beta_channel = true;
    await save();
    betaChecking.value = true;
    betaStatus.value = t('settings.beta_checking');
    betaError.value = '';
    window.ipcRenderer.send('main:check-for-updates', { beta: true });
};

const copyBetaCmd = async () => {
    try {
        await navigator.clipboard.writeText(betaComposerCmd);
        copiedBetaCmd.value = true;
        setTimeout(() => (copiedBetaCmd.value = false), 2000);
    } catch {}
};

const onUpdateAvailable = (_: unknown, info?: { version?: string }) => {
    if (!betaChecking.value) return;
    betaChecking.value = false;
    betaStatus.value = info?.version ? `v${info.version}` : t('settings.update_available');
};

const onUpdateNotAvailable = () => {
    if (!betaChecking.value) return;
    betaChecking.value = false;
    betaStatus.value = t('settings.beta_not_available');
};

const onUpdateError = (_: unknown, message: string) => {
    if (!betaChecking.value) return;
    betaChecking.value = false;
    betaStatus.value = '';
    betaError.value = message;
};

onMounted(() => {
    window.ipcRenderer.on('autoUpdater:update-available', onUpdateAvailable);
    window.ipcRenderer.on('autoUpdater:update-not-available', onUpdateNotAvailable);
    window.ipcRenderer.on('autoUpdater:error', onUpdateError);
});

onUnmounted(() => {
    window.ipcRenderer.removeListener('autoUpdater:update-available', onUpdateAvailable);
    window.ipcRenderer.removeListener('autoUpdater:update-not-available', onUpdateNotAvailable);
    window.ipcRenderer.removeListener('autoUpdater:error', onUpdateError);
});
</script>

<template>
    <div>
        <SettingsRow :label="$t('settings.app_version')">
            <div class="flex items-center gap-2">
                <span class="text-sm text-base-content/60">{{ settingsStore.settings.version ?? '-' }}</span>
                <span
                    v-if="settingsStore.settings.beta_channel"
                    class="badge badge-xs badge-warning font-medium"
                >
                    Beta
                </span>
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

        <SettingsRow
            :label="$t('settings.beta_channel')"
            :hint="$t('settings.beta_channel_hint')"
        >
            <div class="flex flex-col items-end gap-2 max-w-xs">
                <div class="flex items-center gap-2">
                    <button
                        type="button"
                        class="btn btn-xs btn-warning"
                        :disabled="betaChecking"
                        @click="checkBetaNow()"
                    >
                        {{ settingsStore.settings.beta_channel ? $t('settings.check_beta_updates') : $t('settings.switch_to_beta') }}
                    </button>
                    <input
                        type="checkbox"
                        class="toggle toggle-warning toggle-sm"
                        :aria-label="$t('settings.beta_channel')"
                        v-model="settingsStore.settings.beta_channel"
                        @change="toggleBetaChannel()"
                    />
                </div>
                <p
                    v-if="betaError"
                    class="text-xs text-error text-right"
                >
                    {{ betaError }}
                </p>
                <p
                    v-else-if="betaStatus"
                    class="text-xs text-base-content/70 text-right"
                >
                    {{ betaStatus }}
                </p>
                <div
                    v-if="settingsStore.settings.beta_channel"
                    class="w-full p-2 rounded border border-base-content/15 bg-base-200/60 text-left space-y-1"
                >
                    <div class="flex items-center justify-between gap-2 text-[11px] text-base-content/70">
                        <span>{{ $t('settings.beta_packages_hint') }}</span>
                        <button
                            type="button"
                            class="link text-[11px]"
                            @click="copyBetaCmd()"
                        >
                            {{ copiedBetaCmd ? 'Copied' : 'Copy' }}
                        </button>
                    </div>
                    <code class="block text-[11px] font-mono break-all text-base-content">{{ betaComposerCmd }}</code>
                </div>
            </div>
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.auto_launch')"
            :divider="false"
        >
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
    </div>
</template>
