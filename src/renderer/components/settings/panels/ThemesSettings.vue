<script setup lang="ts">
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@ui/stores/settings';
import SettingsRow from '../SettingsRow.vue';
import ThemeCard from '../ThemeCard.vue';
import CustomThemeModal from '../CustomThemeModal.vue';
import { themeLayout, themeName } from '../../../../shared/theme';

type Card = {
    key: string;
    value: string;
    name: string;
    dataTheme?: string;
    colors?: Record<string, string>;
};

const settingsStore = useSettingsStore();
const { t } = useI18n();
const customThemeModal = ref<InstanceType<typeof CustomThemeModal> | null>(null);

const builtInCards = computed<Card[]>(() =>
    Object.entries(settingsStore.themes)
        .filter(([key]) => key !== 'custom')
        .map(([key, name]) => ({ key, value: key, name, dataTheme: key }))
);

const customCard: Card = {
    key: 'custom',
    value: 'custom',
    name: settingsStore.themes.custom,
    dataTheme: 'custom'
};

const cards = computed(() => [...builtInCards.value, customCard]);
const isActive = (card: Card) => settingsStore.settings.theme === card.value;

const installedThemes = computed(() => settingsStore.settings.installed_themes ?? []);
const selectedInstalled = computed(() =>
    installedThemes.value.find((theme) => themeName(theme.id) === settingsStore.settings.theme)
);
const nativeSkin = useNativeSkin();
const hasThemeLayout = computed(() => {
    const layout = themeLayout(selectedInstalled.value);
    return nativeSkin.value ? layout.cli === true : Object.keys(layout).length > 0;
});

async function pick(card: Card) {
    settingsStore.settings.theme = card.value;
    await settingsStore.update();
    if (card.value === 'system') window.ipcRenderer.send('native-theme');
    if (card.value === 'custom') customThemeModal.value?.open();
}
</script>

<template>
    <div>
        <SettingsRow
            v-if="selectedInstalled && hasThemeLayout"
            :label="t('settings.use_theme_layout')"
        >
            <input
                type="checkbox"
                class="toggle toggle-sm toggle-accent"
                :aria-label="t('settings.use_theme_layout')"
                v-model="settingsStore.settings.use_theme_layout"
                @change="settingsStore.update()"
            />
        </SettingsRow>

        <ul class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-3 gap-y-4 pb-2">
            <ThemeCard
                v-for="card in cards"
                :key="card.key"
                :name="card.name"
                :data-theme="card.dataTheme"
                :colors="card.colors"
                :active="isActive(card)"
                :label="card.name"
                @pick="pick(card)"
            >
                <button
                    v-if="isActive(card) && card.value === 'custom'"
                    type="button"
                    class="btn btn-ghost btn-xs -my-1"
                    @click.stop="customThemeModal?.open()"
                >
                    {{ t('settings.edit') }}
                </button>
            </ThemeCard>
        </ul>

        <CustomThemeModal ref="customThemeModal" />
    </div>
</template>
