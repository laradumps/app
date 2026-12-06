<script lang="ts" setup>
import { useSettingsStore } from '@ui/stores/settings';
import { Payload } from '@ui/types/Payload';
import DumpItem from '@ui/dumps/DumpItem.vue';
import { ClockIcon } from '@heroicons/vue/24/outline';
import { computed, ref } from 'vue';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { appPlatform } from '../../shared/platform';
import { groupFile, groupLabel, regionClock } from '@ui/utils/dumpGrouping';
import dayjs from 'dayjs';

const props = withDefaults(
    defineProps<{
        dumpsBagFiltered: Payload[];
        groupedDumps: Record<string, Payload[]>;
        groupStickyClass?: string;
        groupMarginClass?: string;
        selecting?: boolean;
    }>(),
    { groupStickyClass: 'sticky top-0', selecting: false }
);

const settingsStore = useSettingsStore();
const nativeSkin = useNativeSkin();
const { isTerminal, layout } = useThemeLayout();
const isCleanDump = computed(() => nativeSkin.value && !isTerminal.value && !layout.value.dump);
const regionTime = appPlatform === 'win32' ? regionClock : undefined;
const collapsedBursts = ref(new Set<string>());
const toggleBurst = (key: string) => {
    const next = new Set(collapsedBursts.value);
    if (!next.delete(key)) next.add(key);
    collapsedBursts.value = next;
};
const orderedGroup = (group: Payload[]) =>
    settingsStore.settings.dump_order === 'normal' ? group.slice().reverse() : group;
const visibleGroupItems = (group: Payload[], key: string) => {
    const items = orderedGroup(group);
    if (isCleanDump.value && items.length > 1 && collapsedBursts.value.has(key)) {
        return items.slice(0, 1);
    }
    return items;
};
const burstRoleFor = (idx: number, total: number, collapsed: boolean): 'single' | 'first' | 'middle' | 'last' => {
    if (total <= 1) return 'single';
    if (collapsed) return 'first';
    if (idx === 0) return 'first';
    if (idx === total - 1) return 'last';
    return 'middle';
};
</script>

<template>
    <div
        id="dumps-base"
        data-ld-part="dumps"
        class="w-full mb-10"
        v-if="dumpsBagFiltered.length > 0"
        :class="{
            'flex flex-col-reverse': settingsStore.settings.dump_order === 'normal',
            'pt-2': !settingsStore.settings.grouped_by_time && !isCleanDump
        }"
    >
        <div
            v-for="(group, groupKey, index) in groupedDumps"
            :key="groupKey"
            class="w-full"
            :class="groupMarginClass ? { [groupMarginClass]: index === 0 } : {}"
        >
            <div
                v-if="!isCleanDump && settingsStore.settings.grouped_by_time && group.length > 1"
                data-ld-part="group"
                class="z-70 flex items-center gap-2.5 py-2 text-xs bg-base-200 ld-on-surface backdrop-blur-md"
                :class="[props.groupStickyClass, 'pl-10 pr-4']"
            >
                <ClockIcon
                    v-if="!nativeSkin"
                    class="absolute left-[0.84375rem] size-3.5 text-base-content/40"
                />
                <span
                    v-if="nativeSkin"
                    class="tabular-nums font-semibold text-base-content/70"
                    :title="groupKey"
                    >{{ groupLabel(groupKey, undefined, regionTime)
                    }}<span
                        v-if="groupFile(group)"
                        class="font-normal text-base-content/50"
                    >
                        · {{ groupFile(group) }}</span
                    ></span
                >
                <span
                    v-else
                    class="tabular-nums tracking-wider text-base-content/70"
                    :title="groupKey"
                    >{{ dayjs(groupKey).format('HH:mm:ss') }}</span
                >
                <span class="h-px flex-1 bg-base-content/10"></span>
                <span
                    class="shrink-0 rounded-full bg-base-content/10 px-2 py-0.5 font-mono text-ld-2xs text-base-content/50"
                    >{{ group.length }}</span
                >
            </div>

            <div
                v-for="(payload, itemIdx) in visibleGroupItems(group, groupKey)"
                :key="payload.id"
                :id="payload.id"
                class="relative w-full dump-cv"
                :class="{
                    'mb-3': !groupMarginClass && !isCleanDump,
                    '-mt-3':
                        groupMarginClass && !isCleanDump && settingsStore.settings.grouped_by_time && itemIdx === 0,
                    'pl-6': selecting && isCleanDump
                }"
            >
                <slot
                    name="select"
                    :payload="payload"
                    :is-clean-dump="isCleanDump"
                />
                <DumpItem
                    class="w-full group text-sm"
                    :payload="payload"
                    :show-time="!settingsStore.settings.grouped_by_time"
                    :file-in-header="
                        !isCleanDump && nativeSkin && groupKey !== 'ungrouped' && groupFile(group) !== null
                    "
                    :burst-role="
                        isCleanDump ? burstRoleFor(itemIdx, group.length, collapsedBursts.has(groupKey)) : 'single'
                    "
                    :burst-count="isCleanDump ? group.length : 1"
                    :burst-collapsed="isCleanDump && collapsedBursts.has(groupKey)"
                    @toggle-burst="toggleBurst(groupKey)"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.dump-cv {
    content-visibility: auto;
    contain-intrinsic-size: auto 120px;
}
</style>
