<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { usePayloadStore } from '@ui/stores/payload';
import { TrashIcon } from '@heroicons/vue/24/outline';
import MenuRow from '@/components/navbar/MenuRow.vue';
import { useLogStore } from '@/store/logs';
import { useProfileStore } from '@/store/profile';
import { useClearAll } from '@/composables/useClearAll';
import { useConfirm } from '@/composables/useConfirm';
import { useI18n } from 'vue-i18n';

const payloadStore = usePayloadStore();
const logStore = useLogStore();
const profileStore = useProfileStore();

const { clear } = useClearAll();
const confirmAction = useConfirm();
const { t } = useI18n();

let asking = false;

const clearAll = async (): Promise<void> => {
    if (asking) return;
    asking = true;

    try {
        if (await confirmAction(t('confirm.clear_all_title'), t('confirm.clear_all_message'))) {
            clear();
        }
    } finally {
        asking = false;
    }
};

const hasPayload = computed(() => {
    return (
        payloadStore.payload.length > 0 ||
        Object.values(logStore.logs).length > 0 ||
        logStore.incomingCount > 0 ||
        Object.values(profileStore.profiles).length > 0
    );
});

const onClear = () => clearAll();

onMounted(() => {
    window.ipcRenderer.on('clear', onClear);
    window.ipcRenderer.on('app:local-shortcut-execute::clear_all', onClear);
    window.addEventListener('ld-clear-all', onClear);
});

onUnmounted(() => {
    window.ipcRenderer.removeListener('clear', onClear);
    window.ipcRenderer.removeListener('app:local-shortcut-execute::clear_all', onClear);
    window.removeEventListener('ld-clear-all', onClear);
});
</script>

<template>
    <MenuRow
        v-show="hasPayload"
        :label="$t('clear_all_screens')"
        danger
        @click="clearAll"
    >
        <TrashIcon class="size-4" />
    </MenuRow>
</template>
