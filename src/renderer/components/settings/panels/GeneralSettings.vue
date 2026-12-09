<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@ui/stores/settings';
import { useI18nStore } from '@/store/i18n';
import { useSettingsSave } from '@/composables/useSettingsSave';
import BetaBadge from '@/components/app/BetaBadge.vue';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';
import { appPlatform } from '../../../../shared/platform';

const settingsStore = useSettingsStore();
const localeStore = useI18nStore();
const { locale } = useI18n({ useScope: 'global' });
const { save } = useSettingsSave();

const isMac = appPlatform === 'darwin';

const saveLanguage = async () => {
    localeStore.set(settingsStore.settings.language);
    locale.value = localeStore.value;
    await save();
};

const saveAutoLaunch = async () => {
    window.ipcRenderer.send('set-auto-launch', { value: settingsStore.settings.auto_launch });
    await save();
};
</script>

<template>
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
                        :key="key"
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
                        :key="key"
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
</template>
