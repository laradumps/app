<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import type { IpcRendererEvent } from 'electron';
import {
    CheckCircleIcon,
    ExclamationCircleIcon,
    SparklesIcon,
    WrenchScrewdriverIcon,
    XMarkIcon,
    ArrowPathIcon,
    CheckIcon
} from '@heroicons/vue/24/outline';
import { useXdebugSetup } from '@/composables/useXdebugSetup';
import { useXDebug } from '@/store/xdebug';
import { useCurrentProject } from '@ui/stores/current-project';
import type { XDebugYml } from '../../../shared/types/xdebug';
import { useToastStore } from '@ui/stores/toast';
import { useI18n } from 'vue-i18n';

const xDebugStore = useXDebug();
const currentProjectStore = useCurrentProject();
const { active: isXdebugActive } = storeToRefs(xDebugStore);
const { phase, envInfo, steps, errorMessage, logs, aiPrompt, checkOrPrompt, startAutoSetup, connectNow, close } =
    useXdebugSetup();

const IPC_EVENTS = {
    MAIN_SETTING_GET_XDEBUG_ENVS: 'main:setting-get-xdebug-environments',
    CONNECT_XDEBUG: 'connect-xdebug',
    DISCONNECT_XDEBUG: 'disconnect-xdebug',
    SETTINGS_ENV_XDEBUG_FILE_CONTENTS: 'settings:env-xdebug-file-contents',
    XDEBUG_ERROR: 'xdebug-error',
    XDEBUG_CONNECTOR_DISCONNECT: 'xdebug-connector::disconnect',
    XDEBUG_CONNECT_CLOSED: 'xdebug-connect-closed'
} as const;

let handleXdebugClosedRef: (() => void) | null = null;
let handleXdebugFileContentsRef: ((event: Event, config: XDebugYml) => void) | null = null;
const onXdebugError = (_: IpcRendererEvent, error: Error) => console.error('Xdebug error:', error);
const toastStore = useToastStore();
const i18n = useI18n();
const onXdebugMode = (_: IpcRendererEvent, { mode, state }: { mode: 'debug' | 'off'; state: 'applying' | 'failed' }) => {
    if (state === 'failed') toastStore.show(i18n.t('xdebug_mode.failed'), 'error');
    else toastStore.show(i18n.t(mode === 'debug' ? 'xdebug_mode.arming' : 'xdebug_mode.disarming'), 'info', 8000);
};
const disconnectFromXdebug = () => window.ipcRenderer.send(IPC_EVENTS.DISCONNECT_XDEBUG);
const connectToXdebug = () => {
    window.ipcRenderer.send(IPC_EVENTS.MAIN_SETTING_GET_XDEBUG_ENVS, currentProjectStore.projectInfo?.path ?? '');
};

const requestEnableXdebug = async (forceModal = false) => {
    const projectPath = currentProjectStore.projectInfo?.path ?? '';
    const ready = await checkOrPrompt(
        projectPath,
        () => {
            isXdebugActive.value = true;
            connectToXdebug();
        },
        forceModal
    );
    if (!ready) {
        isXdebugActive.value = false;
    }
};

const onToggleXdebug = () => {
    if (isXdebugActive.value) {
        isXdebugActive.value = false;
    } else {
        void requestEnableXdebug(false);
    }
};

const onOpenWizard = () => {
    void requestEnableXdebug(true);
};

const onMenuAction = (_event: unknown, name: string) => {
    if (name === 'xdebug') onToggleXdebug();
};

const onWindowMenuAction = (event: Event) => {
    if ((event as CustomEvent<string>).detail === 'xdebug') onToggleXdebug();
};

watch(isXdebugActive, (active) => {
    window.ipcRenderer.send('menu:state', { xdebug: active });
    if (!active) {
        disconnectFromXdebug();
    }
});

watch(
    () => xDebugStore.current.project_path,
    (path) => {
        isXdebugActive.value = Boolean(path);
    }
);

onMounted(() => {
    isXdebugActive.value = Boolean(xDebugStore.current.project_path);
    window.addEventListener('ld-toggle-xdebug', onToggleXdebug);
    window.addEventListener('ld-open-xdebug-wizard', onOpenWizard);
    window.addEventListener('ld-menu-action', onWindowMenuAction);
    window.ipcRenderer.on('menu:action', onMenuAction);

    window.ipcRenderer.on(IPC_EVENTS.XDEBUG_ERROR, onXdebugError);
    window.ipcRenderer.on('xdebug:mode', onXdebugMode);
    window.ipcRenderer.on(IPC_EVENTS.XDEBUG_CONNECTOR_DISCONNECT, disconnectFromXdebug);

    handleXdebugClosedRef = () => setTimeout(() => (isXdebugActive.value = false), 800);
    window.ipcRenderer.on(IPC_EVENTS.XDEBUG_CONNECT_CLOSED, handleXdebugClosedRef);

    handleXdebugFileContentsRef = (_: Event, config: XDebugYml) => {
        xDebugStore.setCurrent(config);
        window.ipcRenderer.send(IPC_EVENTS.CONNECT_XDEBUG, config);
    };
    window.ipcRenderer.on(IPC_EVENTS.SETTINGS_ENV_XDEBUG_FILE_CONTENTS, handleXdebugFileContentsRef);
});

onUnmounted(() => {
    window.removeEventListener('ld-toggle-xdebug', onToggleXdebug);
    window.removeEventListener('ld-open-xdebug-wizard', onOpenWizard);
    window.removeEventListener('ld-menu-action', onWindowMenuAction);
    window.ipcRenderer.off('menu:action', onMenuAction);
    window.ipcRenderer.off(IPC_EVENTS.XDEBUG_ERROR, onXdebugError);
    window.ipcRenderer.off('xdebug:mode', onXdebugMode);
    window.ipcRenderer.off(IPC_EVENTS.XDEBUG_CONNECTOR_DISCONNECT, disconnectFromXdebug);
    if (handleXdebugClosedRef) {
        window.ipcRenderer.off(IPC_EVENTS.XDEBUG_CONNECT_CLOSED, handleXdebugClosedRef);
    }
    if (handleXdebugFileContentsRef) {
        window.ipcRenderer.off(IPC_EVENTS.SETTINGS_ENV_XDEBUG_FILE_CONTENTS, handleXdebugFileContentsRef);
    }
});

const copiedAi = ref(false);

const envBadge = computed(() => {
    const kind = envInfo.value?.kind;
    if (kind === 'herd') return 'Herd';
    if (kind === 'docker') return 'Docker';
    if (kind === 'wsl') return 'WSL';
    return 'Local';
});

const primaryActionLabel = computed(() => {
    if (envInfo.value?.status === 'needs_config') return 'Configure Automatically';
    return 'Install & Configure';
});

const copyToAi = async () => {
    if (!aiPrompt.value) return;
    try {
        await navigator.clipboard.writeText(aiPrompt.value);
        copiedAi.value = true;
        setTimeout(() => (copiedAi.value = false), 1800);
    } catch {}
};
</script>

<template>
    <Teleport to="body">
        <div
            v-if="phase !== 'closed'"
            class="fixed inset-0 z-[500] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            @click.self="phase !== 'running' && close()"
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Xdebug Setup Wizard"
                class="w-full max-w-lg rounded-xl border border-base-content/15 bg-base-200 text-base-content shadow-2xl overflow-hidden"
            >
                <!-- Header -->
                <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-base-content/10 bg-base-300/40">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <div class="grid place-items-center size-7 rounded-lg bg-primary/15 text-primary shrink-0">
                            <WrenchScrewdriverIcon class="size-4" />
                        </div>
                        <div class="min-w-0">
                            <h3 class="text-[0.84375rem] font-semibold text-base-content leading-tight">
                                Xdebug Setup Wizard
                            </h3>
                            <p
                                v-if="envInfo"
                                class="text-ld-xs font-mono text-base-content/50 truncate mt-0.5"
                            >
                                {{ envInfo.label }}
                            </p>
                        </div>
                    </div>

                    <div class="flex items-center gap-2 shrink-0">
                        <span
                            v-if="envInfo"
                            class="px-2 py-0.5 rounded-full border border-base-content/12 bg-base-content/[0.05] font-mono text-ld-2xs font-semibold uppercase tracking-wide text-base-content/70"
                        >
                            {{ envBadge }}
                        </span>
                        <button
                            v-if="phase !== 'running'"
                            type="button"
                            aria-label="Close"
                            class="grid place-items-center size-6 rounded-md text-base-content/50 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                            @click="close"
                        >
                            <XMarkIcon class="size-4" />
                        </button>
                    </div>
                </div>

                <!-- Body -->
                <div class="px-5 py-4 space-y-4 text-ld-md">
                    <!-- Checking -->
                    <div
                        v-if="phase === 'checking'"
                        class="py-8 flex flex-col items-center justify-center gap-3 text-base-content/65"
                    >
                        <ArrowPathIcon class="size-6 animate-spin text-primary" />
                        <span>Inspecting PHP &amp; Xdebug environment…</span>
                    </div>

                    <!-- Prompt -->
                    <template v-else-if="phase === 'prompt' && envInfo">
                        <p class="text-base-content/85 leading-relaxed">
                            <template v-if="envInfo.status === 'no_php'">
                                LaraDumps could not find a PHP binary for this project. Make sure PHP, Herd, Docker, or
                                WSL is available, or copy the diagnostic prompt for your AI assistant.
                            </template>
                            <template v-else-if="envInfo.status === 'not_installed'">
                                Xdebug was not detected in
                                <strong class="font-semibold text-base-content">{{ envInfo.label }}</strong>. Would you
                                like LaraDumps to install and configure it automatically?
                            </template>
                            <template v-else-if="envInfo.status === 'needs_config'">
                                Xdebug is installed in
                                <strong class="font-semibold text-base-content">{{ envInfo.label }}</strong>, but needs
                                configuration to connect to LaraDumps on port
                                <code class="font-mono text-ld-xs">{{ envInfo.expectedClientPort }}</code>.
                            </template>
                            <template v-else>
                                Xdebug is already installed and configured in
                                <strong class="font-semibold text-base-content">{{ envInfo.label }}</strong>. You can
                                re-run the setup check or connect now.
                            </template>
                        </p>

                        <div
                            v-if="envInfo.issues.length"
                            class="rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 space-y-1 text-xs text-warning"
                        >
                            <div
                                v-for="(issue, i) in envInfo.issues"
                                :key="i"
                                class="flex items-start gap-2"
                            >
                                <span class="mt-1 size-1.5 rounded-full bg-warning shrink-0"></span>
                                <span>{{ issue }}</span>
                            </div>
                        </div>

                        <div
                            v-if="envInfo.status !== 'no_php'"
                            class="rounded-lg border border-base-content/10 bg-base-100/70 px-3.5 py-2.5 font-mono text-ld-xs text-base-content/65 space-y-1"
                        >
                            <div
                                v-if="envInfo.dockerService"
                                class="flex justify-between gap-2"
                            >
                                <span class="text-base-content/45">docker service</span>
                                <span class="truncate text-base-content">{{ envInfo.dockerService }}</span>
                            </div>
                            <div
                                v-if="envInfo.dockerEnvKeys"
                                class="flex justify-between gap-2"
                            >
                                <span class="text-base-content/45">.env keys</span>
                                <span class="truncate text-base-content">{{
                                    [
                                        envInfo.dockerEnvKeys.modeKey,
                                        envInfo.dockerEnvKeys.configKey,
                                        envInfo.dockerEnvKeys.ideConfigKey || 'PHP_IDE_CONFIG'
                                    ]
                                        .filter(Boolean)
                                        .join(', ')
                                }}</span>
                            </div>
                            <div
                                v-if="envInfo.kind === 'docker' && envInfo.phpStormServerName"
                                class="flex justify-between gap-2"
                            >
                                <span class="text-base-content/45">PHP_IDE_CONFIG</span>
                                <span class="truncate text-base-content">serverName={{ envInfo.phpStormServerName }}</span>
                            </div>
                            <div class="flex justify-between gap-2">
                                <span class="text-base-content/45">start_with_request</span>
                                <span class="text-base-content">trigger (idekey=PHPSTORM)</span>
                            </div>
                            <div class="flex justify-between gap-2">
                                <span class="text-base-content/45">client_host</span>
                                <span class="text-base-content">{{ envInfo.expectedClientHost }}</span>
                            </div>
                            <div class="flex justify-between gap-2">
                                <span class="text-base-content/45">client_port</span>
                                <span class="text-base-content">{{ envInfo.expectedClientPort }}</span>
                            </div>
                            <div
                                v-if="envInfo.scanDir || envInfo.loadedIni"
                                class="flex justify-between gap-2"
                            >
                                <span class="text-base-content/45">config target</span>
                                <span class="truncate text-base-content">{{
                                    envInfo.scanDir ? `${envInfo.scanDir}/99-laradumps-xdebug.ini` : envInfo.loadedIni
                                }}</span>
                            </div>
                        </div>
                    </template>

                    <!-- Running / Success / Error steps -->
                    <template v-else>
                        <ol class="space-y-2">
                            <li
                                v-for="step in steps"
                                :key="step.id"
                                class="flex items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors"
                                :class="
                                    step.status === 'running'
                                        ? 'border-primary/35 bg-primary/[0.06]'
                                        : step.status === 'error'
                                          ? 'border-error/35 bg-error/[0.07]'
                                          : 'border-base-content/8 bg-base-100/60'
                                "
                            >
                                <span class="mt-0.5 shrink-0">
                                    <ArrowPathIcon
                                        v-if="step.status === 'running'"
                                        class="size-4 animate-spin text-primary"
                                    />
                                    <CheckCircleIcon
                                        v-else-if="step.status === 'done'"
                                        class="size-4 text-success"
                                    />
                                    <CheckCircleIcon
                                        v-else-if="step.status === 'skipped'"
                                        class="size-4 text-base-content/40"
                                    />
                                    <ExclamationCircleIcon
                                        v-else-if="step.status === 'error'"
                                        class="size-4 text-error"
                                    />
                                    <span
                                        v-else
                                        class="block size-4 rounded-full border border-base-content/20"
                                    ></span>
                                </span>
                                <div class="min-w-0 flex-1">
                                    <div
                                        class="font-medium leading-snug"
                                        :class="
                                            step.status === 'pending'
                                                ? 'text-base-content/45'
                                                : step.status === 'error'
                                                  ? 'text-error'
                                                  : 'text-base-content'
                                        "
                                    >
                                        {{ step.label }}
                                    </div>
                                    <div
                                        v-if="step.detail"
                                        class="mt-0.5 font-mono text-ld-xs break-words"
                                        :class="step.status === 'error' ? 'text-error/90' : 'text-base-content/50'"
                                    >
                                        {{ step.detail }}
                                    </div>
                                </div>
                            </li>
                        </ol>

                        <div
                            v-if="phase === 'success'"
                            class="rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs text-success font-medium"
                        >
                            Xdebug is installed, configured, and verified with LaraDumps. Ready to debug!
                        </div>

                        <div
                            v-if="phase === 'error' && errorMessage"
                            class="space-y-2"
                        >
                            <div class="rounded-lg border border-error/30 bg-error/10 px-3.5 py-2.5 text-xs text-error">
                                {{ errorMessage }}
                            </div>
                            <details
                                v-if="logs"
                                class="rounded-lg border border-base-content/10 bg-base-100/70 px-3 py-2 text-ld-xs"
                            >
                                <summary class="cursor-pointer select-none font-medium text-base-content/60">
                                    Technical output
                                </summary>
                                <pre
                                    class="mt-2 max-h-36 overflow-auto whitespace-pre-wrap break-all font-mono text-ld-2xs text-base-content/70"
                                >{{ logs }}</pre>
                            </details>
                        </div>
                    </template>
                </div>

                <!-- Footer Actions -->
                <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-base-content/10 bg-base-300/30">
                    <button
                        v-if="phase !== 'checking' && phase !== 'running' && aiPrompt"
                        type="button"
                        class="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-ld-xs font-medium cursor-pointer transition-colors"
                        :class="
                            phase === 'error'
                                ? 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/25'
                                : 'border-base-content/15 bg-base-content/[0.04] text-base-content/75 hover:bg-base-content/10 hover:text-base-content'
                        "
                        @click="copyToAi"
                    >
                        <CheckIcon
                            v-if="copiedAi"
                            class="size-3.5 text-success"
                        />
                        <SparklesIcon
                            v-else
                            class="size-3.5"
                        />
                        <span>{{ copiedAi ? 'Copied for AI!' : 'Copy to AI' }}</span>
                    </button>
                    <span v-else></span>

                    <div class="flex items-center gap-2">
                        <template v-if="phase === 'prompt'">
                            <button
                                type="button"
                                class="h-7 px-2.5 rounded-md text-ld-xs text-base-content/60 hover:bg-base-content/8 hover:text-base-content cursor-pointer transition-colors"
                                @click="connectNow"
                            >
                                Connect anyway
                            </button>
                            <button
                                v-if="envInfo?.status !== 'no_php'"
                                type="button"
                                class="h-7 px-3 rounded-md bg-primary text-primary-content text-ld-xs font-medium hover:opacity-90 cursor-pointer transition-opacity"
                                @click="startAutoSetup"
                            >
                                {{ primaryActionLabel }}
                            </button>
                        </template>

                        <template v-else-if="phase === 'running'">
                            <span class="text-ld-xs text-base-content/50">Setting up Xdebug…</span>
                        </template>

                        <template v-else-if="phase === 'success'">
                            <button
                                type="button"
                                class="h-7 px-3.5 rounded-md bg-success text-success-content text-ld-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                                @click="connectNow"
                            >
                                Open Xdebug
                            </button>
                        </template>

                        <template v-else-if="phase === 'error'">
                            <button
                                type="button"
                                class="h-7 px-2.5 rounded-md text-ld-xs text-base-content/60 hover:bg-base-content/8 hover:text-base-content cursor-pointer transition-colors"
                                @click="connectNow"
                            >
                                Connect anyway
                            </button>
                            <button
                                type="button"
                                class="h-7 px-3 rounded-md border border-base-content/15 bg-base-content/[0.06] text-ld-xs font-medium text-base-content hover:bg-base-content/12 cursor-pointer transition-colors"
                                @click="startAutoSetup"
                            >
                                Try again
                            </button>
                        </template>
                    </div>
                </div>
            </div>
        </div>
    </Teleport>
</template>
