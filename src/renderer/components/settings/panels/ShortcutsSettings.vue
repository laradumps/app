<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@ui/stores/settings';
import { useSettingsSave } from '@/composables/useSettingsSave';
import { beautifyShortcut, toElectronFormat } from '@/utils/shortcut';
import SettingsRow from '../SettingsRow.vue';
import { acceleratorFromEvent } from '../../../../shared/accelerator';
import { appPlatform } from '../../../../shared/platform';

const settingsStore = useSettingsStore();
const { save } = useSettingsSave();
const i18n = useI18n();

const editMode = ref(false);

onBeforeUnmount(() => {
    if (editMode.value) window.ipcRenderer.send('settings.init-shortcuts');
});

const recordShortcut = (event: KeyboardEvent) => {
    const accelerator = acceleratorFromEvent(event, appPlatform === 'darwin');
    if (accelerator) (event.currentTarget as HTMLInputElement).value = beautifyShortcut(accelerator, appPlatform);
};

const editShortcut = () => {
    editMode.value = true;
    window.ipcRenderer.send('settings.clear-shortcuts', {});
};

const saveShortcuts = async () => {
    document.querySelectorAll<HTMLInputElement>('.js-shortcut').forEach((element) => {
        if (element.value.toString() !== '') {
            settingsStore.settings.shortcuts[element.name] = {
                label: element.dataset.label,
                originalValue: element.value,
                keys: toElectronFormat(element.value)
            };
        }
    });

    await save();
    window.ipcRenderer.send('settings.init-shortcuts');
    alert(i18n.t('settings.shortcut.save_message'));
    editMode.value = false;
};
</script>

<template>
    <div>
        <SettingsRow
            v-for="(shortcut, key) in settingsStore.settings.shortcuts"
            :key="key"
            :label="$t(shortcut.label)"
        >
            <input
                type="text"
                :disabled="!editMode"
                readonly
                :placeholder="editMode ? $t('settings.shortcut_placeholder') : ''"
                :name="key"
                :data-label="shortcut.label"
                class="js-shortcut disabled:text-base-content/80 input input-bordered input-sm w-52 max-w-full"
                :value="beautifyShortcut(shortcut.keys, appPlatform)"
                @keydown="recordShortcut"
            />
        </SettingsRow>

        <div class="mt-5 flex gap-2 justify-end">
            <button
                @click="editShortcut"
                type="button"
                class="btn btn-sm btn-ghost"
            >
                {{ $t('settings.edit') }}
            </button>
            <button
                @click="saveShortcuts"
                type="button"
                class="btn btn-sm btn-primary"
            >
                {{ $t('settings.save') }}
            </button>
        </div>
    </div>
</template>
