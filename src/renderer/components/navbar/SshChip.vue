<script setup lang="ts">
import { computed } from 'vue';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import { useSSHStore } from '@/store/ssh';

const sshStore = useSSHStore();
const connection = computed(() => (sshStore.listenId ? sshStore.getConnection(sshStore.listenId) : undefined));

const openMenu = async (event: MouseEvent) => {
    if (!connection.value) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
        x: rect.left,
        y: rect.bottom + 4,
        items: [
            { label: connection.value.host, enabled: false },
            { separator: true },
            { id: 'listen', label: 'Stop Listening' },
            { id: 'edit', label: 'Edit Connection…' }
        ]
    });
    if (picked && connection.value) {
        window.dispatchEvent(new CustomEvent('ld-ssh', { detail: { action: picked, id: connection.value.id } }));
    }
};
</script>

<template>
    <button
        v-if="connection"
        type="button"
        class="inline-flex items-center gap-1.5 h-6 px-1.5 rounded-md text-[0.7rem] font-medium text-base-content/70 hover:bg-base-content/10 cursor-pointer"
        :title="`SSH · ${connection.username}@${connection.host}`"
        @click="openMenu"
    >
        <ArrowPathIcon
            v-if="sshStore.connecting"
            class="size-3 animate-spin"
        />
        <span
            v-else
            class="size-1.5 rounded-full"
            :class="sshStore.connected ? 'bg-success' : 'bg-error'"
        />
        <span class="max-w-32 truncate">{{ connection.name }}</span>
    </button>
</template>
