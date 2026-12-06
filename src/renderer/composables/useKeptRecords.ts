import { computed, shallowRef, watch } from 'vue';
import { useRecordData } from '../../lens/record-data';
import { usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';

export function useKeptRecords(screen: string) {
    const payloadStore = usePayloadStore();
    const settingsStore = useSettingsStore();
    const items = computed(() => payloadStore.get(screen) as Record<string, any>[]);
    const data = shallowRef(useRecordData());
    let lastId: string | undefined;

    watch(
        () => items.value.at(-1)?.id,
        (id) => {
            const list = items.value;
            const from = lastId === undefined ? -1 : list.findLastIndex((payload) => payload.id === lastId);
            if (lastId !== undefined && from === -1) data.value = useRecordData();
            if (screen === 'brain' && from === -1) data.value.brainStore.clear();
            for (let i = from + 1; i < list.length; i++) data.value.keep(list[i]);
            lastId = id;

            const limit = settingsStore.settings.limit_dumps || 500;
            for (const records of [data.value.mails, data.value.jobs, data.value.logs]) {
                if (records.value.length > limit) records.value.splice(0, records.value.length - limit);
            }
        },
        { immediate: true }
    );

    return data;
}
