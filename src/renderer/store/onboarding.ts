import { computed, reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import { ipc } from '@/ipc/client';
import { useScreenStore } from '@/store/screen';
import { hasSeenDump, usePayloadStore } from '@ui/stores/payload';
import { isViewer } from '../../shared/platform';
import type { InstallReason, InstallStep, ProjectInspection, ProjectKind } from '../../main/project-checks';
import type { WizardStep, XdebugEnvironmentInfo } from '../../main/xdebug-setup';
import {
    captureFromConfig,
    isWelcomeDump,
    LENS_EXTRA_OBSERVERS,
    pluginsChanged,
    pluginsToEnable,
    shouldOnboard,
    type CaptureChoices,
    type LensPluginEntry,
    type Runner
} from '@/utils/onboarding';

export type OnboardingView = 'idle' | 'project' | 'install' | 'tools' | 'dump';
export type ItemStatus = 'idle' | 'running' | 'ok' | 'failed' | 'warning';
export type XdebugStatus = 'checking' | 'missing' | 'unconfigured' | 'no_php' | 'ddev' | 'running' | 'ready' | 'failed';

const FLAG_KEY = 'laradumps.onboarding';
const CONNECTION_TIMEOUT_MS = 5000;

const readFlag = (): string | null => {
    try {
        return localStorage.getItem(FLAG_KEY);
    } catch {
        return null;
    }
};

const writeFlag = (value: string | null) => {
    try {
        if (value) localStorage.setItem(FLAG_KEY, value);
        else localStorage.removeItem(FLAG_KEY);
    } catch {
        return;
    }
};

const emptyItems = (): Record<InstallStep | 'connection', ItemStatus> => ({
    package: 'idle',
    config: 'idle',
    connection: 'idle'
});

const XDEBUG_STATUS: Record<XdebugEnvironmentInfo['status'], XdebugStatus> = {
    ready: 'ready',
    needs_config: 'unconfigured',
    not_installed: 'missing',
    no_php: 'no_php'
};

export const useOnboardingStore = defineStore('onboarding', () => {
    const payloadStore = usePayloadStore();
    const screenStore = useScreenStore();

    const view = ref<OnboardingView>('idle');
    const projectCount = ref<number | null>(null);
    const project = ref<ProjectInspection | null>(null);
    const invalidFolder = ref('');
    const manual = ref(false);
    const manualKind = ref<ProjectKind>('laravel');
    const items = reactive(emptyItems());
    const command = ref('');
    const failure = ref<{ reason: InstallReason; detail: string } | null>(null);
    const log = ref<string[]>([]);
    const runner = ref<Runner>('php');
    const celebrating = ref(false);

    const plugins = ref<LensPluginEntry[]>([]);
    const pickedPlugins = ref<string[]>([]);
    const loadingPlugins = ref(false);
    const captureAll = ref<boolean | null>(false);
    const captureDumps = ref(true);
    const keepDumps = ref(true);
    const saving = ref(false);

    const xdebug = reactive({
        status: 'checking' as XdebugStatus,
        info: null as XdebugEnvironmentInfo | null,
        steps: [] as WizardStep[],
        error: '',
        prompt: ''
    });

    let toolsLoadedFor = '';
    let savedCapture: CaptureChoices | null = null;
    let welcomed: (() => void) | null = null;
    let sawWelcome = false;

    const active = computed(() => view.value !== 'idle');
    const kind = computed<ProjectKind>(() => (project.value ? project.value.kind : manualKind.value));
    const itemKeys = computed<(keyof typeof items)[]>(() =>
        kind.value === 'laravel' ? ['package', 'config', 'connection'] : ['package', 'config']
    );
    const readyCount = computed(() => itemKeys.value.filter((key) => items[key] === 'ok').length);
    const installing = computed(() => itemKeys.value.some((key) => items[key] === 'running'));
    const installed = computed(() => itemKeys.value.every((key) => items[key] === 'ok' || items[key] === 'warning'));
    const busy = computed(() => installing.value || saving.value || xdebug.status === 'running');
    const canSetUp = computed(() => projectCount.value === 0 && !active.value);

    const reset = () => {
        project.value = null;
        invalidFolder.value = '';
        manual.value = false;
        Object.assign(items, emptyItems());
        command.value = '';
        failure.value = null;
        log.value = [];
        runner.value = 'php';
        sawWelcome = false;
        plugins.value = [];
        pickedPlugins.value = [];
        captureAll.value = false;
        captureDumps.value = true;
        keepDumps.value = true;
        savedCapture = null;
        toolsLoadedFor = '';
        Object.assign(xdebug, { status: 'checking', info: null, steps: [], error: '', prompt: '' });
    };

    const start = () => {
        writeFlag(null);
        celebrating.value = false;
        reset();
        view.value = 'project';
    };

    const leave = (flag: 'done' | 'skipped') => {
        writeFlag(flag);
        screenStore.activeScreen('home');
        view.value = 'idle';
    };

    const skip = () => {
        leave('skipped');
    };

    const finish = () => {
        leave('done');
        celebrating.value = true;
    };

    const waitForFirstDump = () => {
        if (payloadStore.payload.length) finish();
        else view.value = 'dump';
    };

    const goManual = () => {
        manual.value = true;
        waitForFirstDump();
    };

    /** True when the dump is the package's own greeting: proof of the connection, not something to list. */
    const intercept = (content: Record<string, unknown>): boolean => {
        if (!active.value) return false;
        if (isWelcomeDump(content)) {
            sawWelcome = true;
            welcomed?.();
            if (view.value === 'project') goManual();
            return true;
        }
        if (view.value === 'project' || view.value === 'dump') finish();
        return false;
    };

    const choose = async () => {
        const picked = (await ipc.invoke('main:project-pick')) as ProjectInspection | null;
        if (!picked) return;
        reset();
        if (!picked.valid) {
            invalidFolder.value = picked.name;
            view.value = 'project';
            return;
        }
        project.value = picked;
        view.value = 'install';
    };

    const awaitWelcome = async () => {
        items.connection = 'running';
        if (!sawWelcome) {
            await new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, CONNECTION_TIMEOUT_MS);
                welcomed = () => {
                    clearTimeout(timer);
                    resolve();
                };
            });
            welcomed = null;
        }
        items.connection = sawWelcome ? 'ok' : 'warning';
    };

    const install = async () => {
        const target = project.value;
        if (!target || installing.value) return;
        failure.value = null;
        log.value = [];
        sawWelcome = false;
        Object.assign(items, emptyItems(), { package: 'running' });

        try {
            const result = await ipc.invoke('main:project-install', target.path);
            if (!result.ok) {
                items[result.step as InstallStep] = 'failed';
                failure.value = { reason: result.reason, detail: result.detail };
                return;
            }
            runner.value = result.runner;
            if (result.config) {
                savedCapture = captureFromConfig(result.config);
                captureAll.value = savedCapture.captureAll;
                captureDumps.value = savedCapture.captureDumps;
                keepDumps.value = savedCapture.keepDumps;
            }
            items.package = 'ok';
            items.config = 'ok';
        } catch (error) {
            items[items.package === 'ok' ? 'config' : 'package'] = 'failed';
            failure.value = { reason: 'failed', detail: (error as Error)?.message ?? String(error) };
            return;
        }

        ipc.send('storage.check', { applicationPath: target.path });
        if (target.kind === 'laravel') await awaitWelcome();
    };

    const testConnection = async () => {
        if (!project.value) return;
        sawWelcome = false;
        items.connection = 'running';
        await ipc.invoke('main:project-test-dump', project.value.path);
        await awaitWelcome();
    };

    const loadPlugins = async (path: string) => {
        loadingPlugins.value = true;
        try {
            const list = (await ipc.invoke('main:lens-plugins-list', path)) as LensPluginEntry[];
            if (project.value?.path !== path) return;
            plugins.value = Array.isArray(list) ? list : [];
            pickedPlugins.value = plugins.value.filter((p) => p.installed && p.enabled).map(({ id }) => id);
        } catch {
            plugins.value = [];
        } finally {
            loadingPlugins.value = false;
        }
    };

    const applyXdebugInfo = (info: XdebugEnvironmentInfo, prompt?: string) => {
        xdebug.info = info;
        xdebug.prompt = prompt ?? '';
        xdebug.status = XDEBUG_STATUS[info.status] ?? 'no_php';
    };

    const detectXdebug = async (path: string) => {
        if (project.value?.ddev) {
            xdebug.status = 'ddev';
            return;
        }
        xdebug.status = 'checking';
        try {
            const result = await ipc.invoke('xdebug:detect', path);
            if (project.value?.path === path) applyXdebugInfo(result.info, result.aiPrompt);
        } catch {
            xdebug.status = 'no_php';
        }
    };

    const installXdebug = async () => {
        const path = project.value?.path;
        if (!path || xdebug.status === 'running') return;
        Object.assign(xdebug, { status: 'running', steps: [], error: '' });
        try {
            const result = await ipc.invoke('xdebug:setup', path);
            xdebug.steps = result.steps ?? [];
            applyXdebugInfo(result.info, result.aiPrompt);
            xdebug.status = result.ok ? 'ready' : 'failed';
            xdebug.error = result.ok ? '' : (result.error ?? '');
        } catch (error) {
            xdebug.status = 'failed';
            xdebug.error = (error as Error)?.message ?? String(error);
        }
    };

    const openTools = () => {
        view.value = 'tools';
        const path = project.value?.path;
        if (!path || toolsLoadedFor === path) return;
        toolsLoadedFor = path;
        if (kind.value === 'laravel') void loadPlugins(path);
        void detectXdebug(path);
    };

    /** Saves the Tools step. False when the Lens plugins could not be written. */
    const saveTools = async (): Promise<boolean> => {
        const path = project.value?.path;
        if (!path || kind.value !== 'laravel') {
            waitForFirstDump();
            return true;
        }

        saving.value = true;
        let saved = true;
        try {
            if (pluginsChanged(plugins.value, pickedPlugins.value)) {
                saved = await ipc.invoke('main:lens-plugins-install', {
                    projectPath: path,
                    plugins: pluginsToEnable(plugins.value, pickedPlugins.value)
                });
            }
            if (savedCapture?.captureAll !== captureAll.value) {
                ipc.send('storage.update-section', {
                    path,
                    section: 'lens.observers',
                    values: Object.fromEntries(LENS_EXTRA_OBSERVERS.map((name) => [name, captureAll.value]))
                });
            }
            if (savedCapture?.captureDumps !== captureDumps.value || savedCapture?.keepDumps !== keepDumps.value) {
                ipc.send('storage.update-section', {
                    path,
                    section: 'app.observers',
                    values: { dump: captureDumps.value, original_dump: !captureDumps.value || keepDumps.value }
                });
            }
            savedCapture = {
                captureAll: captureAll.value,
                captureDumps: captureDumps.value,
                keepDumps: keepDumps.value
            };
        } catch {
            saved = false;
        } finally {
            saving.value = false;
        }
        waitForFirstDump();
        return saved;
    };

    const init = () => {
        if (isViewer) return;

        ipc.on('storage.get.reply', (_event, stored: Record<string, string>) => {
            const first = projectCount.value === null;
            projectCount.value = Object.keys(stored ?? {}).length;
            if (first && shouldOnboard({ projects: projectCount.value, flag: readFlag(), seenDump: hasSeenDump() })) {
                start();
            }
        });

        ipc.on('project-install-progress', (_event, progress) => {
            if (progress.log) log.value.push(progress.log);
            if (!progress.step) return;
            items[progress.step as InstallStep] = progress.state === 'done' ? 'ok' : 'running';
            command.value = progress.command ?? '';
        });

        ipc.on('xdebug:setup-progress', (_event, steps: WizardStep[]) => {
            if (xdebug.status === 'running') xdebug.steps = steps;
        });
    };

    return {
        view,
        active,
        busy,
        canSetUp,
        celebrating,
        project,
        kind,
        invalidFolder,
        manual,
        manualKind,
        items,
        itemKeys,
        readyCount,
        installing,
        installed,
        command,
        failure,
        log,
        runner,
        plugins,
        pickedPlugins,
        loadingPlugins,
        captureAll,
        captureDumps,
        keepDumps,
        saving,
        xdebug,
        init,
        start,
        skip,
        finish,
        goManual,
        intercept,
        choose,
        install,
        testConnection,
        openTools,
        saveTools,
        installXdebug
    };
});
