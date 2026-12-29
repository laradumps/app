<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    Cog6ToothIcon,
    RectangleGroupIcon,
    InboxStackIcon,
    BellIcon,
    PuzzlePieceIcon,
    KeyIcon,
    CommandLineIcon,
    SwatchIcon,
    ArrowDownTrayIcon
} from '@heroicons/vue/24/outline';
import { settingsPage } from '@/composables/usePages';
import { useUpdater } from '@/composables/useUpdater';
import { isStoreBuild } from '../../../shared/platform';
import AppPage from '@/components/page/AppPage.vue';
import PageNav, { type PageNavItem } from '@/components/page/PageNav.vue';
import GeneralSettings from './panels/GeneralSettings.vue';
import UpdatesSettings from './panels/UpdatesSettings.vue';
import AppearanceSettings from './panels/AppearanceSettings.vue';
import ThemesSettings from './panels/ThemesSettings.vue';
import LimitedDumpsSettings from './panels/LimitedDumpsSettings.vue';
import NotificationSettings from './panels/NotificationSettings.vue';
import IntegrationSettings from './panels/IntegrationSettings.vue';
import ShortcutsSettings from './panels/ShortcutsSettings.vue';
import McpSettings from './panels/McpSettings.vue';

const { t } = useI18n();
const { hasPendingUpdate } = useUpdater();

const navGroups = [
    [
        ['app', Cog6ToothIcon],
        ['updates', ArrowDownTrayIcon],
        ['appearance', RectangleGroupIcon],
        ['themes', SwatchIcon],
        ['notifications', BellIcon],
        ['shortcuts', KeyIcon],
        ['capture', InboxStackIcon],
        ['integrations', PuzzlePieceIcon],
        ['mcp', CommandLineIcon]
    ]
] as const;

const navItems = computed<PageNavItem[]>(() =>
    navGroups.flatMap((group) =>
        group
            .filter(([id]) => id !== 'updates' || !isStoreBuild)
            .map(([id, icon]) => ({
                id,
                icon,
                label: id === 'appearance' ? t('settings.sections.appearance') : t(`settings.sections.${id}`),
                badge: id === 'updates' && hasPendingUpdate.value ? '1' : undefined
            }))
    )
);

const current = computed(() => navItems.value.find((item) => item.id === settingsPage.value));

const select = (id: string) => {
    settingsPage.value = id;
};
</script>

<template>
    <AppPage data-testid="settings-page">
        <template #nav>
            <PageNav
                :model-value="settingsPage"
                :items="navItems"
                :label="$t('settings.settings')"
                @update:model-value="select"
            />
        </template>

        <div class="mb-4">
            <h2 class="text-base font-semibold text-base-content">
                {{ current?.label }}
            </h2>
        </div>
        <LimitedDumpsSettings v-if="settingsPage === 'capture'" />
        <AppearanceSettings v-else-if="settingsPage === 'appearance'" />
        <ThemesSettings v-else-if="settingsPage === 'themes'" />
        <NotificationSettings v-else-if="settingsPage === 'notifications'" />
        <IntegrationSettings v-else-if="settingsPage === 'integrations'" />
        <GeneralSettings v-else-if="settingsPage === 'app'" />
        <UpdatesSettings v-else-if="settingsPage === 'updates'" />
        <ShortcutsSettings v-else-if="settingsPage === 'shortcuts'" />
        <McpSettings v-else-if="settingsPage === 'mcp'" />
    </AppPage>
</template>
