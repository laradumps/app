<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import MenuRow from '@/components/navbar/MenuRow.vue';
import { deepClone } from '@ui/utils/deep_clone';
import { BookmarkIcon } from '@heroicons/vue/24/outline';

const savedStore = useSavedDumpsStore();

const hasSaved = computed(() => savedStore.count > 0);

const openSavedWindow = () => {
    if (!hasSaved.value) return;

    const payload = deepClone(savedStore.all);

    window.ipcRenderer.send('screen-window:show', {
        screen: 'saved',
        payload,
        position: {}
    });
};

onMounted(() => window.addEventListener('ld-open-saved', openSavedWindow));
onUnmounted(() => window.removeEventListener('ld-open-saved', openSavedWindow));
watch(hasSaved, (has) => window.ipcRenderer.send('menu:state', { hasSaved: has }), { immediate: true });

watch(
    () => savedStore.count,
    () => {
        const payload = deepClone(savedStore.all);
        window.ipcRenderer.send('send-screen-window-update', {
            screen: 'saved',
            payload
        });
    }
);
</script>

<template>
    <MenuRow
        v-if="hasSaved"
        :label="$t('menu.saved_dumps')"
        :value="savedStore.count"
        @click="openSavedWindow"
    >
        <BookmarkIcon class="size-4" />
    </MenuRow>
</template>
