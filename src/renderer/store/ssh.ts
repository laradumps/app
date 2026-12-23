import { Ref, ref } from 'vue';
import { defineStore } from 'pinia';
import { SEALED, type ConnectionConfig } from '../../shared/types/ssh';

export const useSSHStore = defineStore('ssh', () => {
    let storedConnections: ConnectionConfig[] = [];
    const storedConnectionsRaw = localStorage.getItem('ssh-connections');
    if (storedConnectionsRaw) {
        storedConnections = JSON.parse(storedConnectionsRaw);
    }
    const connections: Ref<ConnectionConfig[]> = ref(storedConnections);
    const connecting = ref(false);
    const connected = ref(false);
    const listenId = ref<number | null>(null);

    const getConnection = (id: number): ConnectionConfig | undefined => {
        return connections.value.find((connection: ConnectionConfig) => connection.id === id);
    };

    const setConnecting = (value: boolean) => {
        connecting.value = value;
    };

    const setConnected = (value: boolean) => {
        connected.value = value;
    };

    const addConnection = (config: ConnectionConfig) => {
        connections.value.push(config);
        localStorage.setItem('ssh-connections', JSON.stringify(connections.value));
    };

    const updateConnection = (id: number, config: ConnectionConfig): void => {
        const index = connections.value.findIndex((connection: ConnectionConfig) => connection.id === id);
        if (index !== -1) {
            connections.value[index] = config;
            localStorage.setItem('ssh-connections', JSON.stringify(connections.value));
        }
    };

    const remove = (id: number) => {
        const index = connections.value.findIndex((connection: ConnectionConfig) => connection.id === id);
        if (index !== -1) {
            connections.value.splice(index, 1);
            localStorage.setItem('ssh-connections', JSON.stringify(connections.value));
        }
    };

    const isPlain = (connection: ConnectionConfig) =>
        [connection.password, connection.passphrase].some((secret) => secret && !secret.startsWith(SEALED));

    if (storedConnections.some(isPlain)) {
        window.ipcRenderer
            .invoke('ssh:seal', storedConnections)
            .then((sealed: ConnectionConfig[]) => {
                sealed.forEach(({ id, password, passphrase }) => {
                    const connection = getConnection(id);
                    if (connection && isPlain(connection))
                        updateConnection(id, { ...connection, password, passphrase });
                });
            })
            .catch(() => {});
    }

    return {
        connections,
        listenId,
        connected,
        setConnecting,
        connecting,
        remove,
        getConnection,
        addConnection,
        updateConnection,
        setConnected
    };
});
