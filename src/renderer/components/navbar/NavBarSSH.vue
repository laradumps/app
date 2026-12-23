<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import { ServerIcon } from '@heroicons/vue/24/solid';
import { ServerIcon as ServerIconOutline } from '@heroicons/vue/24/outline';
import MenuRow from '@/components/navbar/MenuRow.vue';
import MenuSubpanel from '@/components/navbar/MenuSubpanel.vue';

import { useSSHStore } from '@/store/ssh';
import { storeToRefs } from 'pinia';
import { Ref } from 'vue';
import { ConnectionConfig } from '../../../shared/types/ssh';
import { onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { PlusIcon } from '@heroicons/vue/24/outline';
import { ArrowUpTrayIcon } from '@heroicons/vue/20/solid';
import { useConfirm } from '@/composables/useConfirm';

const confirmAction = useConfirm();
const sshStore = useSSHStore();
const form: Ref<ConnectionConfig> = ref({
    id: Date.now(),
    name: '',
    host: '',
    port: 22,
    username: '',
    auth_type: 'key',
    password: '',
    private_key: '',
    passphrase: '',
    new_window: false,
    connected: false
});
const editId = ref<number | null>(null);
const emit = defineEmits(['connected']);
const { listenId, connected } = storeToRefs(sshStore);
const view = inject<Ref<string>>('menuView', ref('root'));

const listening = computed(() => sshStore.connections.find((c: ConnectionConfig) => c.id === listenId.value)?.name);

const onMenuSsh = (event: Event) => {
    event.preventDefault();
    const { action, id } = (event as CustomEvent<{ action: string; id?: number }>).detail;
    if (action === 'add') addConnection();
    else if (action === 'edit' && id) editConnection(id);
    else if (action === 'listen' && id) listen(id, listenId.value !== id);
};

onMounted(() => {
    window.addEventListener('ld-ssh', onMenuSsh);
    window.ipcRenderer.on('ssh:connect-response', connectResponse);
    window.ipcRenderer.on('ssh:listen-response', listenResponse);
});

onUnmounted(() => {
    window.removeEventListener('ld-ssh', onMenuSsh);
    window.ipcRenderer.removeAllListeners('ssh:connect-response');
    window.ipcRenderer.removeAllListeners('ssh:listen-response');
    window.ipcRenderer.removeAllListeners('choose-file-response');
});

const connect = () => {
    if (sshStore.connecting) return;
    sshStore.setConnecting(true);

    if (editId.value) {
        window.ipcRenderer.send('ssh:connect', { ...form.value }, { state: 'edit', notify: true });
        return;
    }
    window.ipcRenderer.send('ssh:connect', { ...form.value }, { state: 'create', notify: true });
};

const connectResponse = (event: any, response: any) => {
    sshStore.setConnecting(false);

    if (response.data.state === 'create' && response.connected) {
        sshStore.addConnection(response.config);
        ssh_modal.close();
        emit('connected');
        if (!listenId.value) listen(response.config.id, true);
    }

    if (response.data.state === 'edit' && response.connected) {
        sshStore.updateConnection(response.config.id, response.config);
        ssh_modal.close();
        emit('connected');
    }
};

const listen = (id: number, checked: boolean) => {
    connected.value = false;
    window.ipcRenderer.send('ssh:disconnect');
    listenId.value = checked ? id : null;
    if (listenId.value) {
        sshStore.setConnecting(true);
        let conn = sshStore.getConnection(id);
        window.ipcRenderer.send('ssh:listen', { ...conn });
    } else {
        const connection: ConnectionConfig | undefined = sshStore.getConnection(id);

        if (connection) {
            connection.connected = false;
            sshStore.updateConnection(id, connection);
        }
    }
};

const listenResponse = (event: any, response: { connected: boolean }) => {
    sshStore.setConnecting(false);
    if (!response.connected) sshFailed();

    connected.value = response.connected;

    if (listenId.value) {
        const connection: ConnectionConfig | undefined = sshStore.getConnection(listenId.value);
        if (connection) {
            connection.connected = true;
            sshStore.updateConnection(listenId.value, connection);
        }

        return;
    }

    window.ipcRenderer.send('ssh:disconnect');
};

const removeConnection = async (id: number) => {
    if (!(await confirmAction(i18n.t('ssh.remove_connection'), i18n.t('ssh.remove_connection_confirm')))) return;

    if (listenId.value === id) {
        window.ipcRenderer.send('ssh:disconnect');
        listenId.value = null;
    }
    sshStore.remove(id);
};

const removeEditing = async () => {
    const id = editId.value;
    if (!id) return;
    ssh_modal.close();
    await removeConnection(id);
};

const addConnection = () => {
    form.value = {
        id: Date.now(),
        name: '',
        host: '',
        port: 22,
        username: '',
        auth_type: 'key',
        password: '',
        private_key: '',
        new_window: false,
        connected: false
    };
    editId.value = null;
    ssh_modal.showModal();
};

const editConnection = (id: number) => {
    let conn = sshStore.getConnection(id);
    form.value = { ...conn };
    editId.value = id;
    ssh_modal.showModal();
};

const closeModal = () => ssh_modal.close();

const chooseFile = () => {
    window.ipcRenderer.send('choose-file');
};

window.ipcRenderer.on('choose-file-response', (_, filePath) => {
    form.value.passphrase = '';
    form.value.private_key = filePath;
});
</script>

<template>
    <MenuRow
        v-show="view === 'root'"
        :label="$t('menu.ssh')"
        :value="listening ?? $t('menu.off')"
        drill
        data-opens="ssh"
        @click="view = 'ssh'"
    >
        <ServerIcon
            v-if="connected"
            class="size-4 text-success"
        />
        <ServerIconOutline
            v-else
            class="size-4"
        />
    </MenuRow>

    <MenuSubpanel
        v-if="view === 'ssh'"
        :title="$t('menu.ssh')"
    >
        <template #action>
            <button
                type="button"
                :aria-label="$t('ssh.add_connection')"
                :title="$t('ssh.add_connection')"
                class="grid place-items-center size-6 rounded-md text-base-content/60 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                @click="addConnection"
            >
                <PlusIcon class="size-4" />
            </button>
        </template>

        <div
            v-for="connection in sshStore.connections"
            :key="`connection-${connection.id}`"
            class="flex items-center w-full h-8 gap-2.5 px-2 rounded-md text-[0.8rem] text-base-content/70 hover:bg-base-content/10 hover:text-base-content"
        >
            <span
                aria-hidden="true"
                class="size-1.5 shrink-0 rounded-full"
                :class="connected && connection.id === listenId ? 'bg-success' : 'bg-base-content/20'"
            ></span>
            <button
                type="button"
                :title="$t('ssh.edit_connection')"
                class="flex-1 min-w-0 truncate text-left cursor-pointer"
                @click="editConnection(connection.id)"
            >
                {{ connection.name }}
            </button>
            <ArrowPathIcon
                v-if="sshStore.connecting && connection.id === listenId"
                class="size-3.5 shrink-0 animate-spin"
            />
            <input
                type="checkbox"
                class="toggle toggle-xs toggle-accent shrink-0"
                :aria-label="connection.name"
                :checked="connection.id === listenId"
                @change="listen(connection.id, ($event.target as HTMLInputElement).checked)"
            />
        </div>

        <MenuRow
            v-if="sshStore.connections.length === 0"
            :label="$t('ssh.add_connection')"
            @click="addConnection"
        >
            <PlusIcon class="size-4" />
        </MenuRow>
    </MenuSubpanel>

    <Teleport to="body">
        <dialog
            id="ssh_modal"
            data-keep-open
            class="modal"
        >
            <form
                class="modal-box max-w-md space-y-4 text-sm"
                @submit.prevent="connect"
            >
                <h3 class="font-semibold text-base">
                    {{ editId ? $t('ssh.edit_connection') : $t('ssh.add_connection') }}
                </h3>

                <label class="block space-y-1">
                    <span class="text-xs text-base-content/70">{{ $t('ssh.name') }}</span>
                    <input
                        type="text"
                        v-model="form.name"
                        placeholder="production-server"
                        class="input input-sm w-full"
                    />
                </label>

                <div class="grid grid-cols-[1fr_6rem] gap-2">
                    <label class="block space-y-1">
                        <span class="text-xs text-base-content/70">{{ $t('ssh.host') }}</span>
                        <input
                            type="text"
                            v-model="form.host"
                            placeholder="1.2.3.4"
                            class="input input-sm w-full font-mono"
                        />
                    </label>
                    <label class="block space-y-1">
                        <span class="text-xs text-base-content/70">{{ $t('ssh.port') }}</span>
                        <input
                            type="number"
                            v-model="form.port"
                            class="input input-sm w-full font-mono"
                        />
                    </label>
                </div>

                <label class="block space-y-1">
                    <span class="text-xs text-base-content/70">{{ $t('ssh.username') }}</span>
                    <input
                        type="text"
                        v-model="form.username"
                        placeholder="forge"
                        class="input input-sm w-full font-mono"
                    />
                </label>

                <label class="block space-y-1">
                    <span class="text-xs text-base-content/70">{{ $t('ssh.auth_type') }}</span>
                    <select
                        v-model="form.auth_type"
                        class="select select-sm w-full"
                    >
                        <option value="key">Private Key (Recommended)</option>
                        <option value="password">Password</option>
                    </select>
                </label>

                <label
                    v-if="form.auth_type === 'password'"
                    class="block space-y-1"
                >
                    <span class="text-xs text-base-content/70">{{ $t('ssh.password') }}</span>
                    <input
                        type="password"
                        v-model="form.password"
                        class="input input-sm w-full"
                    />
                </label>

                <template v-else>
                    <div class="space-y-1">
                        <label
                            for="ssh-key"
                            class="text-xs text-base-content/70"
                            >{{ $t('ssh.private_key') }}</label
                        >
                        <div class="join w-full">
                            <input
                                id="ssh-key"
                                type="text"
                                v-model="form.private_key"
                                placeholder="~/.ssh/id_rsa"
                                class="input input-sm join-item flex-1 font-mono"
                            />
                            <button
                                type="button"
                                :aria-label="$t('ssh.private_key')"
                                class="btn btn-sm join-item"
                                @click="chooseFile"
                            >
                                <ArrowUpTrayIcon class="size-4" />
                            </button>
                        </div>
                    </div>
                    <label class="block space-y-1">
                        <span class="text-xs text-base-content/70">Passphrase</span>
                        <input
                            type="password"
                            v-model="form.passphrase"
                            :disabled="form.private_key === ''"
                            class="input input-sm w-full"
                        />
                    </label>
                </template>

                <label class="flex items-center justify-between gap-3 pt-1">
                    <span>Show in new window</span>
                    <input
                        type="checkbox"
                        v-model="form.new_window"
                        class="toggle toggle-sm toggle-primary"
                    />
                </label>

                <div class="modal-action">
                    <button
                        v-if="editId"
                        type="button"
                        class="btn btn-sm btn-ghost text-error mr-auto"
                        @click="removeEditing"
                    >
                        {{ $t('remove') }}
                    </button>
                    <button
                        type="button"
                        class="btn btn-sm btn-ghost"
                        @click="closeModal"
                    >
                        {{ $t('installer.cancel') }}
                    </button>
                    <button
                        type="submit"
                        class="btn btn-sm btn-primary min-w-20"
                        :disabled="sshStore.connecting"
                    >
                        <ArrowPathIcon
                            v-if="sshStore.connecting"
                            class="size-4 animate-spin"
                        />
                        <span v-else>{{ $t('ssh.connect') }}</span>
                    </button>
                </div>
            </form>
            <form
                method="dialog"
                class="modal-backdrop"
            >
                <button>{{ $t('installer.cancel') }}</button>
            </form>
        </dialog>
    </Teleport>
</template>
