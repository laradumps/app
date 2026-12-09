<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    Cog6ToothIcon,
    RectangleGroupIcon,
    InboxStackIcon,
    EyeIcon,
    BellIcon,
    PuzzlePieceIcon,
    KeyIcon,
    CommandLineIcon,
    SwatchIcon,
    ArrowDownTrayIcon
} from '@heroicons/vue/24/outline';
import { settingsPage } from '@/composables/usePages';
import { useUpdater } from '@/composables/useUpdater';
import AppPage from '@/components/page/AppPage.vue';
import PageNav, { type PageNavItem } from '@/components/page/PageNav.vue';
import GeneralSettings from './panels/GeneralSettings.vue';
import UpdatesSettings from './panels/UpdatesSettings.vue';
import AppearanceSettings from './panels/AppearanceSettings.vue';
import ThemesSettings from './panels/ThemesSettings.vue';
import LimitedDumpsSettings from './panels/LimitedDumpsSettings.vue';
import ReadingSettings from './panels/ReadingSettings.vue';
import NotificationSettings from './panels/NotificationSettings.vue';
import IntegrationSettings from './panels/IntegrationSettings.vue';
import ShortcutsSettings from './panels/ShortcutsSettings.vue';
import McpSettings from './panels/McpSettings.vue';

const { t } = useI18n();
const { hasPendingUpdate } = useUpdater();

// Sub items of Appearance; 'appearance' stays the id of its General page so old links keep working.
const appearanceChildren: Record<string, string> = { appearance: 'appearance_general', themes: 'themes' };

const navGroups = [
    [
        ['app', Cog6ToothIcon],
        ['updates', ArrowDownTrayIcon],
        ['appearance', RectangleGroupIcon],
        ['themes', SwatchIcon],
        ['notifications', BellIcon],
        ['shortcuts', KeyIcon]
    ],
    [
        ['capture', InboxStackIcon],
        ['reading', EyeIcon]
    ],
    [
        ['integrations', PuzzlePieceIcon],
        ['mcp', CommandLineIcon]
    ]
] as const;

const navItems = computed<PageNavItem[]>(() =>
    navGroups.flatMap((group, groupIndex) =>
        group.map(([id, icon], index) => ({
            id,
            icon,
            label: t(`settings.sections.${appearanceChildren[id] ?? id}`),
            parent: appearanceChildren[id] ? t('settings.sections.appearance') : undefined,
            badge: id === 'updates' && hasPendingUpdate.value ? '1' : undefined,
            separated: groupIndex > 0 && index === 0
        }))
    )
);

const current = computed(() => navItems.value.find((item) => item.id === settingsPage.value));

const sectionDescriptions: Record<string, string> = {
    app: 'Language and startup behavior for LaraDumps.',
    updates: 'Release checks, v5 beta program, and rollback to 4.x.',
    appearance: 'Control navigation layout, window translucency, and typography.',
    themes: 'Choose a built-in theme, install community skins, or customize colors.',
    notifications: 'Configure desktop alerts and dock badge counters.',
    shortcuts: 'Customize keyboard shortcuts for search, clearing, and navigation.',
    capture: 'Keep memory usage predictable during heavy local debugging sessions.',
    reading: 'Adjust how individual dumps display types and execution context.',
    integrations: 'Configure your IDE handler and external editor links.',
    mcp: 'Expose dumps and logs to AI coding agents over local MCP.'
};

const currentDescription = computed(() => (settingsPage.value ? (sectionDescriptions[settingsPage.value] ?? '') : ''));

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
                {{ current?.parent ? `${current.parent} › ${current.label}` : current?.label }}
            </h2>
            <p
                v-if="currentDescription"
                class="mt-0.5 text-ld-md text-base-content/55"
            >
                {{ currentDescription }}
            </p>
        </div>
        <LimitedDumpsSettings v-if="settingsPage === 'capture'" />
        <ReadingSettings v-else-if="settingsPage === 'reading'" />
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
