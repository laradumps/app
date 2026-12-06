import { ref } from 'vue';
import type { WizardStep, XdebugEnvironmentInfo } from '../../main/xdebug-setup';

export type XdebugWizardPhase = 'closed' | 'checking' | 'prompt' | 'running' | 'success' | 'error';

const phase = ref<XdebugWizardPhase>('closed');
const envInfo = ref<XdebugEnvironmentInfo | null>(null);
const steps = ref<WizardStep[]>([]);
const errorMessage = ref('');
const logs = ref('');
const aiPrompt = ref('');
const currentPath = ref('');
let onConnectCallback: (() => void) | null = null;
let progressListenerBound = false;

const onProgress = (_event: unknown, nextSteps: WizardStep[]) => {
    steps.value = nextSteps;
};

function ensureProgressListener() {
    if (progressListenerBound) return;
    try {
        window.ipcRenderer?.on('xdebug:setup-progress', onProgress);
        progressListenerBound = true;
    } catch {
        // Preload allowlist or browser viewer may not expose this channel; never fail app mount.
    }
}

export function useXdebugSetup() {
    ensureProgressListener();

    const close = () => {
        phase.value = 'closed';
        onConnectCallback = null;
    };

    const connectNow = () => {
        const cb = onConnectCallback;
        phase.value = 'closed';
        onConnectCallback = null;
        cb?.();
    };

    /** Checks Xdebug first: connects silently if ready, otherwise opens the auto-setup wizard modal. */
    const checkOrPrompt = async (projectPath: string, onReady: () => void, forceModal = false) => {
        currentPath.value = projectPath;
        onConnectCallback = onReady;
        errorMessage.value = '';
        logs.value = '';
        steps.value = [];

        let checkingTimer: ReturnType<typeof setTimeout> | null = null;
        if (forceModal) {
            phase.value = 'checking';
        } else {
            checkingTimer = setTimeout(() => {
                if (phase.value === 'closed') phase.value = 'checking';
            }, 220);
        }

        try {
            const res = await window.ipcRenderer.invoke('xdebug:detect', projectPath);
            if (checkingTimer) clearTimeout(checkingTimer);

            if (!res || !res.info) {
                errorMessage.value = 'Could not inspect the local PHP/Xdebug environment.';
                phase.value = 'error';
                return false;
            }

            envInfo.value = res.info;
            aiPrompt.value = res.aiPrompt || '';

            if (res.info.status === 'ready' && !forceModal) {
                connectNow();
                return true;
            }

            phase.value = 'prompt';
            return false;
        } catch (err: any) {
            if (checkingTimer) clearTimeout(checkingTimer);
            errorMessage.value = err?.message ?? 'Failed to detect Xdebug environment.';
            phase.value = 'error';
            return false;
        }
    };

    const startAutoSetup = async () => {
        phase.value = 'running';
        errorMessage.value = '';
        logs.value = '';
        steps.value = [
            { id: 'detect', label: 'Detecting PHP environment', status: 'running' },
            { id: 'install', label: 'Installing Xdebug extension', status: 'pending' },
            { id: 'configure', label: 'Configuring Xdebug & environment variables', status: 'pending' },
            { id: 'restart', label: 'Restarting runtime / container', status: 'pending' },
            { id: 'verify', label: 'Verifying PHP & Xdebug module', status: 'pending' },
            { id: 'connect', label: 'Testing connection with LaraDumps', status: 'pending' }
        ];

        try {
            const res = await window.ipcRenderer.invoke('xdebug:setup', currentPath.value);
            if (!res) {
                errorMessage.value = 'Automatic setup did not receive a response from the main process.';
                phase.value = 'error';
                return;
            }

            envInfo.value = res.info;
            steps.value = res.steps || steps.value;
            logs.value = res.logs || '';
            aiPrompt.value = res.aiPrompt || '';

            if (res.ok) {
                phase.value = 'success';
            } else {
                errorMessage.value = res.error || 'Automatic setup could not complete.';
                phase.value = 'error';
            }
        } catch (err: any) {
            errorMessage.value = err?.message ?? 'Unexpected error while configuring Xdebug.';
            phase.value = 'error';
        }
    };

    return {
        phase,
        envInfo,
        steps,
        errorMessage,
        logs,
        aiPrompt,
        checkOrPrompt,
        startAutoSetup,
        connectNow,
        close
    };
}
