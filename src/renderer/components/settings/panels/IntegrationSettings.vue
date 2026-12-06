<script setup lang="ts">
import { useSettingsStore } from '@ui/stores/settings';
import { useSettingsSave } from '@/composables/useSettingsSave';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';

import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';

const settingsStore = useSettingsStore();
const { save } = useSettingsSave();
const { t } = useI18n();

const copyToken = () => {
    navigator.clipboard.writeText(settingsStore.settings.server_token);
    useToastStore().show(t('settings.server_token_copied'), 'success');
};

const regenerateToken = async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    settingsStore.settings.server_token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await save();
};
</script>

<template>
    <div>
        <SettingsRow
            :label="$t('settings.ide_handler')"
            :hint="$t('settings.hints.ide_handler')"
        >
            <div class="w-52 max-w-full">
                <SelectInput
                    v-model="settingsStore.settings.ide_handler"
                    @change="save()"
                >
                    <option
                        v-for="(value, key) in settingsStore.ideHandlerOptions"
                        :value="key"
                    >
                        {{ value }}
                    </option>
                </SelectInput>
            </div>
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.server_token')"
            :hint="$t('settings.hints.server_token')"
        >
            <div class="flex items-center gap-2">
                <code class="max-w-40 truncate rounded bg-base-200 px-2 py-1 text-xs">{{
                    settingsStore.settings.server_token
                }}</code>
                <button
                    type="button"
                    class="btn btn-xs"
                    @click="copyToken()"
                >
                    {{ $t('copy') }}
                </button>
                <button
                    type="button"
                    class="btn btn-xs btn-ghost"
                    @click="regenerateToken()"
                >
                    {{ $t('settings.server_token_regenerate') }}
                </button>
            </div>
        </SettingsRow>

        <SettingsRow :label="$t('settings.show_ssh_button')">
            <input
                type="checkbox"
                class="toggle toggle-sm toggle-accent"
                :aria-label="$t('settings.show_ssh_button')"
                v-model="settingsStore.settings.show_ssh_button"
                @change="save()"
            />
        </SettingsRow>
    </div>
</template>
