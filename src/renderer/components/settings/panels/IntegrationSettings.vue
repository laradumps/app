<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { useSettingsSave } from '@/composables/useSettingsSave';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';

import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';
import { ipc } from '@/ipc/client';
import { parsePorts, serverPorts } from '@shared/server-ports';
import type { PortStatus } from '../../../../main/port-listeners';

const settingsStore = useSettingsStore();
const { save } = useSettingsSave();
const { t } = useI18n();

const copyToken = () => {
    navigator.clipboard.writeText(settingsStore.settings.server_token);
    useToastStore().show(t('settings.server_token_copied'), 'success');
};

const regenerateToken = async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    settingsStore.settings.server_token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await save();
};

const savedPorts = computed(() => serverPorts(settingsStore.settings.server_ports).join(', '));
const failedPorts = ref<PortStatus[]>([]);

const listen = async () => {
    const status = (await ipc.invoke('server.listen')) as PortStatus[];
    failedPorts.value = status.filter(({ error }) => error);
};

const changePorts = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const ports = parsePorts(input.value, settingsStore.settings.mcp_port);
    if (!ports) {
        input.value = savedPorts.value;
        useToastStore().show(t('settings.server_ports_invalid'), 'error', 5000);
        return;
    }
    settingsStore.settings.server_ports = ports;
    input.value = savedPorts.value;
    await save();
    await listen();
};

onMounted(listen);
</script>

<template>
    <div>
        <SettingsRow
            :label="$t('settings.ide_handler')"
            :hint="$t('settings.hints.ide_handler')"
        >
            <div class="w-52 max-w-full">
                <SelectInput
                    v-model="settingsStore.settings.ide_handler"
                    @change="save()"
                >
                    <option
                        v-for="(value, key) in settingsStore.ideHandlerOptions"
                        :value="key"
                    >
                        {{ value }}
                    </option>
                </SelectInput>
            </div>
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.server_ports')"
            :hint="$t('settings.hints.server_ports')"
        >
            <input
                type="text"
                inputmode="numeric"
                class="input input-sm w-52"
                data-ld-part="server-ports"
                :aria-label="$t('settings.server_ports')"
                :aria-invalid="failedPorts.length > 0"
                aria-describedby="server-ports-failed"
                :value="savedPorts"
                @change="changePorts"
            />
            <p
                id="server-ports-failed"
                role="alert"
                class="max-w-52 text-ld-xs text-error"
            >
                <span
                    v-for="{ port, error } in failedPorts"
                    :key="port"
                    class="mt-1 block"
                    >{{
                        $t(error === 'EADDRINUSE' ? 'settings.server_port_busy' : 'settings.server_port_failed', {
                            port,
                            error
                        })
                    }}</span
                >
            </p>
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.server_token')"
            :hint="$t('settings.hints.server_token')"
        >
            <div class="flex items-center gap-2">
                <code class="max-w-40 truncate rounded bg-base-200 px-2 py-1 text-xs">{{
                    settingsStore.settings.server_token
                }}</code>
                <button
                    type="button"
                    class="btn btn-xs"
                    @click="copyToken()"
                >
                    {{ $t('copy') }}
                </button>
                <button
                    type="button"
                    class="btn btn-xs btn-ghost"
                    @click="regenerateToken()"
                >
                    {{ $t('settings.server_token_regenerate') }}
                </button>
            </div>
        </SettingsRow>

        <SettingsRow :label="$t('settings.show_ssh_button')">
            <input
                type="checkbox"
                class="toggle toggle-sm toggle-accent"
                :aria-label="$t('settings.show_ssh_button')"
                v-model="settingsStore.settings.show_ssh_button"
                @change="save()"
            />
        </SettingsRow>
    </div>
</template>
