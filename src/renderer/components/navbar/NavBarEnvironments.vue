<script setup lang="ts">
import { computed, inject, ref, onMounted, onUnmounted, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { AdjustmentsHorizontalIcon } from '@heroicons/vue/24/outline';
import MenuRow from '@/components/navbar/MenuRow.vue';
import MenuSubpanel from '@/components/navbar/MenuSubpanel.vue';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSettingsStore } from '@ui/stores/settings';
import { SPECIAL_ENVIRONMENTS_LIST } from '@/constants';
import { isOn, lensEnabled, valueAt } from '../../../shared/laradumps-yaml';

const currentProjectStore = useCurrentProject();
const settingsStore = useSettingsStore();
const { t } = useI18n();
const view = inject<Ref<string>>('menuView', ref('root'));

const toggleTailLog = () => {
    settingsStore.settings.tail_log_enabled = !settingsStore.settings.tail_log_enabled;
    settingsStore.update();
};

const envState = ref<Record<string, boolean>>({});
const lensOn = ref<boolean | null>(null);

const enabledCount = computed(
    () => Object.values(envState.value).filter(Boolean).length + (settingsStore.settings.tail_log_enabled ? 1 : 0)
);

const loadEnvironmentState = () => {
    if (!currentProjectStore.projectInfo?.path) {
        lensOn.value = null;
        envState.value = {};
        return;
    }

    window.ipcRenderer.send('storage.get-yaml', currentProjectStore.projectInfo.path);
};

const handleYamlReply = (_: any, data: any) => {
    lensOn.value = currentProjectStore.projectInfo?.path ? lensEnabled(data) : null;
    if (!data?.app) return;

    const state: Record<string, boolean> = {};
    SPECIAL_ENVIRONMENTS_LIST.forEach((env) => {
        state[env.value] = isOn(valueAt(data, env.section)?.[env.value]);
    });
    envState.value = state;
};

const toggleEnvironment = (envValue: string, section: string) => {
    if (!currentProjectStore.projectInfo?.path) return;

    const newValue = !envState.value[envValue];
    envState.value[envValue] = newValue;

    window.ipcRenderer.send('storage.update-section', {
        path: currentProjectStore.projectInfo.path,
        section,
        values: { [envValue]: newValue }
    });

    window.ipcRenderer.send('storage.get-environments', currentProjectStore.projectInfo.path);
};

const handleSectionReply = (_: any, reply: { section: string; data?: Record<string, any>; error?: string }) => {
    if (reply?.section !== 'lens') return;
    if (reply.data) lensOn.value = lensEnabled(reply.data);
    else loadEnvironmentState();
};

const toggleLens = () => {
    if (!currentProjectStore.projectInfo?.path) return;

    lensOn.value = !lensOn.value;
    window.ipcRenderer.send('storage.update-section', {
        path: currentProjectStore.projectInfo.path,
        section: 'lens',
        values: { enabled: lensOn.value }
    });
};

onMounted(() => {
    loadEnvironmentState();
    window.ipcRenderer.on('storage.get-yaml.reply', handleYamlReply);
    window.ipcRenderer.on('storage.update-section.reply', handleSectionReply);
});

onUnmounted(() => {
    window.ipcRenderer.off('storage.get-yaml.reply', handleYamlReply);
    window.ipcRenderer.off('storage.update-section.reply', handleSectionReply);
});

currentProjectStore.$subscribe(() => {
    loadEnvironmentState();
});
</script>

<template>
    <MenuRow
        v-show="view === 'root'"
        :label="$t('menu.environments')"
        :value="enabledCount ? t('menu.enabled_count', { n: enabledCount }) : t('menu.off')"
        drill
        data-opens="environments"
        @click="view = 'environments'"
    >
        <AdjustmentsHorizontalIcon class="size-4" />
    </MenuRow>

    <MenuSubpanel
        v-if="view === 'environments'"
        :title="$t('menu.environments')"
    >
        <MenuRow
            v-for="env in SPECIAL_ENVIRONMENTS_LIST"
            :key="env.value"
            toggle
            :label="env.label"
            :model-value="envState[env.value]"
            @update:model-value="toggleEnvironment(env.value, env.section)"
        />
        <div class="my-1 h-px bg-base-content/10"></div>
        <MenuRow
            toggle
            :label="$t('menu.tail_log')"
            :model-value="settingsStore.settings.tail_log_enabled"
            @update:model-value="toggleTailLog()"
        />
        <MenuRow
            v-if="lensOn !== null"
            toggle
            :label="$t('menu.lens')"
            :model-value="lensOn"
            @update:model-value="toggleLens()"
        />
    </MenuSubpanel>
</template>
