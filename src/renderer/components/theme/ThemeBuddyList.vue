<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ThemeBuddyGroups from '@/components/theme/ThemeBuddyGroups.vue';
import { useColorStore } from '@ui/stores/colors';
import { usePayloadStore } from '@ui/stores/payload';
import { useScreenStore } from '@/store/screen';
import { useTailLogStore } from '@/store/tail-log';
import { useSettingsStore } from '@ui/stores/settings';

const COLORS = ['red', 'orange', 'blue', 'green', 'black', 'gray'];

const DOT: Record<string, string> = {
    red: 'bg-error',
    orange: 'bg-warning',
    blue: 'bg-info',
    green: 'bg-success',
    black: 'bg-neutral',
    gray: 'bg-base-content/40'
};

const { t } = useI18n();
const colorStore = useColorStore();
const payloadStore = usePayloadStore();
const screenStore = useScreenStore();
const tailLogStore = useTailLogStore();
const settingsStore = useSettingsStore();

// A color is "online" while the current screen has entries of it; clicking it toggles the same color filter as the header dots.
const buddies = computed(() => {
    const entries: { color?: string }[] =
        screenStore.screen === 'logs' && settingsStore.settings.tail_log_enabled
            ? Object.values(tailLogStore.entries)
            : payloadStore.get(screenStore.screen);

    return COLORS.map((color) => ({
        id: color,
        label: t(`theme_buddies.colors.${color}`),
        count: entries.filter((entry) => entry.color === color).length,
        on: colorStore.colors.includes(color),
        dot: DOT[color]
    }));
});
</script>

<template>
    <aside
        data-ld-part="buddies"
        :aria-label="$t('theme_buddies.label')"
        class="flex flex-col w-48 shrink-0 overflow-y-auto border-l border-base-content/10 bg-base-200 text-xs"
    >
        <!-- On Logs, LogView teleports its "levels to observe" here. -->
        <div
            v-if="screenStore.screen === 'logs'"
            id="ld-buddy-levels"
            class="contents"
        ></div>
        <ThemeBuddyGroups
            v-else
            :online="buddies.filter((buddy) => buddy.count > 0)"
            :offline="buddies.filter((buddy) => buddy.count === 0)"
            @toggle="colorStore.add"
        />
    </aside>
</template>
