<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { useMcpStore } from '@/store/mcp';
import { useToastStore } from '@ui/stores/toast';
import { useSettingsSave } from '@/composables/useSettingsSave';
import McpToolsTable from './McpToolsTable.vue';
import SettingsRow from '../SettingsRow.vue';

const settingsStore = useSettingsStore();
const mcpStore = useMcpStore();
const toast = useToastStore();
const { save } = useSettingsSave();

const mcpServerPath = ref('');
const mcpClient = ref<'cursor' | 'claude' | 'opencode'>('cursor');
const activeTab = ref<'setup' | 'tools'>('setup');

const tools = [
    { name: 'get_logs', description: 'All logs.' },
    { name: 'get_log_details', description: 'Full details of one log, by ID.' },
    { name: 'get_dumps', description: 'All dumps.' },
    { name: 'get_project_info', description: 'The current project.' },
    { name: 'search_dumps', description: 'Search dumps and logs.' },
    { name: 'lens_requests', description: 'Requests Lens recorded, with N+1, slow and error flags.' },
    { name: 'lens_request', description: 'One Lens request: queries by shape, errors, jobs, HTTP calls, timeline.' },
    { name: 'analyze_last_exception', description: 'Prompt: analyze the latest exception or error log.' },
    { name: 'summarize_logs', description: 'Prompt: summarize recent application logs.' }
];

const actions = [
    { name: 'clear_dumps', description: 'Clear all dumps.' },
    { name: 'clear_logs', description: 'Clear all logs.' },
    { name: 'confetti', description: 'Fire confetti on the main window.' },
    { name: 'toggle_env', description: 'Turn an environment or watcher on or off for the current project.' }
];

const clients = [
    { id: 'cursor', label: 'Cursor' },
    { id: 'claude', label: 'Claude Code' },
    { id: 'opencode', label: 'OpenCode' }
] as const;

onMounted(async () => {
    mcpServerPath.value = await window.ipcRenderer.invoke('get-mcp-server-path');
});

const stdioCommand = () => `node ${mcpServerPath.value} --port=${settingsStore.settings.mcp_port}`;

const saveMcpSettings = async () => {
    await save();
    window.ipcRenderer.send('mcp:restart');
};

const copyMcpCommand = (command: string) => {
    navigator.clipboard.writeText(command);
    toast.show('Command copied', 'success');
};

const copyMcpConfig = () => {
    const port = settingsStore.settings.mcp_port;
    let config: unknown;

    if (mcpClient.value === 'cursor') {
        config = { mcpServers: { laradumps: { url: `http://127.0.0.1:${port}/mcp` } } };
    } else if (mcpClient.value === 'opencode') {
        config = {
            $schema: 'https://opencode.ai/config.json',
            mcp: { LaraDumps: { type: 'remote', url: `http://127.0.0.1:${port}/mcp` } }
        };
    } else {
        config = `claude mcp add laradumps http://127.0.0.1:${port}/mcp --transport http`;
    }

    navigator.clipboard.writeText(typeof config === 'string' ? config : JSON.stringify(config, null, 2));
    toast.show(mcpClient.value === 'claude' ? 'Command copied' : 'Configuration copied', 'success');
};
</script>

<template>
    <div class="flex flex-col gap-4">
        <div
            role="tablist"
            class="tabs tabs-box gap-1 self-start"
        >
            <input
                type="radio"
                name="mcp_tabs"
                class="tab"
                aria-label="Setup"
                :checked="activeTab === 'setup'"
                @click="activeTab = 'setup'"
            />
            <input
                type="radio"
                name="mcp_tabs"
                class="tab"
                aria-label="Tools"
                :checked="activeTab === 'tools'"
                @click="activeTab = 'tools'"
            />
        </div>

        <template v-if="activeTab === 'setup'">
            <div>
                <SettingsRow
                    label="Streamable HTTP"
                    hint="Agents connect to the app over local HTTP."
                >
                    <input
                        type="checkbox"
                        class="toggle toggle-sm toggle-accent"
                        aria-label="Streamable HTTP"
                        v-model="settingsStore.settings.mcp_enabled"
                        @change="saveMcpSettings"
                    />
                </SettingsRow>

                <SettingsRow
                    label="Port"
                    hint="Local port the server listens on."
                >
                    <input
                        type="number"
                        class="input input-sm w-28"
                        aria-label="Port"
                        v-model="settingsStore.settings.mcp_port"
                        @change="saveMcpSettings"
                        placeholder="3002"
                    />
                </SettingsRow>

                <SettingsRow
                    label="Payload limit"
                    hint="Most dumps and logs returned to an agent at once."
                >
                    <input
                        type="number"
                        class="input input-sm w-28"
                        aria-label="Payload limit"
                        v-model="settingsStore.settings.mcp_limit_payload_objects"
                        @change="saveMcpSettings"
                        placeholder="10"
                    />
                </SettingsRow>

                <SettingsRow>
                    <template #label>
                        <span>Stdio command</span>
                        <code class="mt-0.5 block font-mono text-ld-xs font-normal break-all text-base-content/55">{{
                            stdioCommand()
                        }}</code>
                    </template>
                    <button
                        type="button"
                        class="btn btn-xs"
                        @click="copyMcpCommand(stdioCommand())"
                    >
                        Copy
                    </button>
                </SettingsRow>
            </div>

            <section
                v-if="settingsStore.settings.mcp_enabled"
                class="flex flex-col gap-2"
            >
                <div class="flex items-center justify-between gap-3">
                    <div
                        role="tablist"
                        class="tabs tabs-box tabs-sm gap-1"
                    >
                        <input
                            v-for="client in clients"
                            :key="client.id"
                            type="radio"
                            name="mcp_conf_tabs"
                            class="tab"
                            :aria-label="client.label"
                            :checked="mcpClient === client.id"
                            @click="mcpClient = client.id"
                        />
                    </div>
                    <button
                        type="button"
                        class="btn btn-xs"
                        @click="copyMcpConfig"
                    >
                        Copy
                    </button>
                </div>
                <pre
                    v-if="mcpClient === 'cursor'"
                    class="ld-mcp-code"
                ><code>{
  "mcpServers": {
    "LaraDumps": {
       "url": "http://127.0.0.1:{{ settingsStore.settings.mcp_port }}/mcp"
    }
  }
}</code></pre>
                <pre
                    v-if="mcpClient === 'claude'"
                    class="ld-mcp-code"
                ><code>claude mcp add laradumps http://127.0.0.1:{{ settingsStore.settings.mcp_port }}/mcp --transport http</code></pre>
                <pre
                    v-if="mcpClient === 'opencode'"
                    class="ld-mcp-code"
                ><code>{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "LaraDumps": {
       "type": "remote",
       "url": "http://127.0.0.1:{{ settingsStore.settings.mcp_port }}/mcp"
    }
  }
}</code></pre>
            </section>

            <section class="flex flex-col gap-2">
                <div class="flex items-baseline justify-between gap-3">
                    <h3 class="text-ld-md font-medium text-base-content">Server log</h3>
                    <span
                        v-if="mcpStore.logs.length > 0"
                        class="text-ld-xs text-base-content/55"
                        >Last {{ mcpStore.logs.length }}, newest first</span
                    >
                </div>
                <div class="ld-mcp-code max-h-60 overflow-y-auto">
                    <p
                        v-for="(log, index) in [...mcpStore.logs].reverse()"
                        :key="index"
                        :class="{
                            'text-error': log.includes('[error]'),
                            'text-success': log.includes('[success]')
                        }"
                        class="whitespace-pre-wrap break-all"
                        v-text="log"
                    ></p>
                    <p
                        v-if="mcpStore.logs.length === 0"
                        class="text-base-content/55"
                        v-text="'Waiting for logs…'"
                    ></p>
                </div>
            </section>
        </template>

        <template v-if="activeTab === 'tools'">
            <McpToolsTable
                title="Data and analysis"
                :rows="tools"
            />
            <McpToolsTable
                title="Actions"
                :rows="actions"
            />
        </template>
    </div>
</template>

<style scoped>
.ld-mcp-code {
    margin: 0;
    padding: 0.625rem 0.75rem;
    border: 1px solid color-mix(in oklab, var(--color-base-content) 10%, transparent);
    border-radius: var(--radius-box);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    line-height: 1.55;
    color: color-mix(in oklab, var(--color-base-content) 80%, transparent);
    white-space: pre-wrap;
    word-break: break-all;
}
</style>
