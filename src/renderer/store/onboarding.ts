import { computed, reactive, ref, toRefs } from 'vue';
import { defineStore } from 'pinia';
import { ipc } from '@/ipc/client';
import { useScreenStore } from '@/store/screen';
import { hasSeenDump, usePayloadStore } from '@ui/stores/payload';
import { useSettingsStore } from '@ui/stores/settings';
import { composerRequire } from '../../shared/install-command';
import { isViewer } from '../../shared/platform';
import type { InstallReason, InstallStep, ProjectInspection, ProjectKind, Runner } from '../../main/project-checks';
import type { WizardStep, XdebugEnvironmentInfo } from '../../main/xdebug-setup';
import {
    captureFromConfig,
    isWelcomeDump,
    LENS_EXTRA_OBSERVERS,
    pluginsChanged,
    pluginsToEnable,
    shouldOnboard,
    type CaptureChoices,
    type LensPluginEntry
} from '@/utils/onboarding';

export type OnboardingView = 'idle' | 'project' | 'install' | 'tools' | 'dump';
export type ItemStatus = 'idle' | 'running' | 'ok' | 'failed' | 'warning';
export type XdebugStatus = XdebugEnvironmentInfo['status'] | 'checking' | 'ddev' | 'running' | 'failed';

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
    } catch {}
};

const blank = () => ({
    project: null as ProjectInspection | null,
    invalidFolder: '',
    items: { package: 'idle', config: 'idle', connection: 'idle' } as Record<InstallStep | 'connection', ItemStatus>,
    command: '',
    failure: null as { reason: InstallReason; detail: string } | null,
    log: [] as string[],
    runner: 'php' as Runner,
    plugins: [] as LensPluginEntry[],
    pickedPlugins: [] as string[],
    capture: { all: false, dumps: true, keep: true } as CaptureChoices,
    xdebug: {
        status: 'checking' as XdebugStatus,
        info: null as XdebugEnvironmentInfo | null,
        steps: [] as WizardStep[],
        error: '',
        prompt: ''
    }
});

export const useOnboardingStore = defineStore('onboarding', () => {
    const payloadStore = usePayloadStore();
    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();

    const view = ref<OnboardingView>('idle');
    const projectCount = ref<number | null>(null);
    const manualKind = ref<ProjectKind>('laravel');
    const celebrating = ref(false);
    const loadingPlugins = ref(false);
    const saving = ref(false);
    const state = reactive(blank());

    let toolsLoaded = false;
    let savedCapture: CaptureChoices | null = null;
    let sawWelcome = false;
    let welcomed = () => {};

    const active = computed(() => view.value !== 'idle');
    const kind = computed<ProjectKind>(() => state.project?.kind ?? manualKind.value);
    const requireCommand = computed(() => `composer ${composerRequire(kind.value, settingsStore.settings.version)}`);
    const itemKeys = computed<(keyof typeof state.items)[]>(() =>
        kind.value === 'laravel' ? ['package', 'config', 'connection'] : ['package', 'config']
    );
    const readyCount = computed(() => itemKeys.value.filter((key) => state.items[key] === 'ok').length);
    const installing = computed(() => itemKeys.value.some((key) => state.items[key] === 'running'));
    const installed = computed(() => itemKeys.value.every((key) => ['ok', 'warning'].includes(state.items[key])));
    const busy = computed(() => installing.value || saving.value || state.xdebug.status === 'running');
    const canSetUp = computed(() => projectCount.value === 0);

    const reset = () => {
        Object.assign(state, blank());
        toolsLoaded = false;
        savedCapture = null;
        sawWelcome = false;
    };

    const start = () => {
        writeFlag(null);
        celebrating.value = false;
        reset();
        view.value = 'project';
    };

    const skip = () => {
        writeFlag('done');
        screenStore.activeScreen('home');
        view.value = 'idle';
    };

    const finish = () => {
        skip();
        celebrating.value = true;
    };

    const waitForFirstDump = () => {
        if (payloadStore.payload.length) finish();
        else view.value = 'dump';
    };

    /** True when the dump is the package's own greeting: proof of the connection, not something to list. */
    const intercept = (content: Record<string, unknown>): boolean => {
        if (!active.value) return false;
        if (isWelcomeDump(content)) {
            sawWelcome = true;
            welcomed();
            if (view.value === 'project') waitForFirstDump();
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
            state.invalidFolder = picked.name;
            view.value = 'project';
            return;
        }
        state.project = picked;
        view.value = 'install';
    };

    const awaitWelcome = async () => {
        state.items.connection = 'running';
        if (!sawWelcome) {
            await new Promise<void>((resolve) => {
                welcomed = resolve;
                setTimeout(resolve, CONNECTION_TIMEOUT_MS);
            });
        }
        state.items.connection = sawWelcome ? 'ok' : 'warning';
    };

    const install = async () => {
        const target = state.project;
        if (!target || installing.value) return;
        state.failure = null;
        state.log = [];
        sawWelcome = false;
        state.items = { ...blank().items, package: 'running' };

        try {
            const result = await ipc.invoke('main:project-install', target.path);
            if (!result.ok) {
                state.items[result.step as InstallStep] = 'failed';
                state.failure = { reason: result.reason, detail: result.detail };
                return;
            }
            state.runner = result.runner;
            if (result.config) {
                savedCapture = captureFromConfig(result.config);
                state.capture = { ...savedCapture };
            }
            state.items.package = 'ok';
            state.items.config = 'ok';
        } catch (error) {
            state.items[state.items.package === 'ok' ? 'config' : 'package'] = 'failed';
            state.failure = { reason: 'failed', detail: (error as Error)?.message ?? String(error) };
            return;
        }

        ipc.send('storage.check', { applicationPath: target.path });
        if (target.kind === 'laravel') await awaitWelcome();
    };

    const testConnection = async () => {
        if (!state.project) return;
        sawWelcome = false;
        state.items.connection = 'running';
        await ipc.invoke('main:project-test-dump', state.project.path);
        await awaitWelcome();
    };

    const loadPlugins = async (path: string) => {
        loadingPlugins.value = true;
        try {
            const list = (await ipc.invoke('main:lens-plugins-list', path)) as LensPluginEntry[];
            if (state.project?.path !== path) return;
            state.plugins = list;
            state.pickedPlugins = list.filter((p) => p.installed && p.enabled).map(({ id }) => id);
        } catch {
            state.plugins = [];
        } finally {
            loadingPlugins.value = false;
        }
    };

    const detectXdebug = async (path: string) => {
        if (state.project?.ddev) {
            state.xdebug.status = 'ddev';
            return;
        }
        try {
            const { info, aiPrompt } = await ipc.invoke('xdebug:detect', path);
            if (state.project?.path === path) {
                Object.assign(state.xdebug, { info, prompt: aiPrompt, status: info.status });
            }
        } catch {
            state.xdebug.status = 'no_php';
        }
    };

    const installXdebug = async () => {
        const path = state.project?.path;
        if (!path || state.xdebug.status === 'running') return;
        Object.assign(state.xdebug, { status: 'running', steps: [], error: '' });
        try {
            const { ok, info, aiPrompt, error } = await ipc.invoke('xdebug:setup', path);
            Object.assign(state.xdebug, { info, prompt: aiPrompt, error, status: ok ? 'ready' : 'failed' });
        } catch (error) {
            state.xdebug.status = 'failed';
            state.xdebug.error = (error as Error)?.message ?? String(error);
        }
    };

    const openTools = () => {
        view.value = 'tools';
        const path = state.project?.path;
        if (!path || toolsLoaded) return;
        toolsLoaded = true;
        if (kind.value === 'laravel') void loadPlugins(path);
        void detectXdebug(path);
    };

    /** Saves the Tools step. False when the Lens plugins could not be written. */
    const saveTools = async (): Promise<boolean> => {
        const { project, plugins, pickedPlugins, capture } = state;
        const path = project?.path;
        if (!path || kind.value !== 'laravel') {
            waitForFirstDump();
            return true;
        }

        saving.value = true;
        let saved = true;
        try {
            if (pluginsChanged(plugins, pickedPlugins)) {
                saved = await ipc.invoke('main:lens-plugins-install', {
                    projectPath: path,
                    plugins: pluginsToEnable(plugins, pickedPlugins)
                });
            }
            if (savedCapture?.all !== capture.all) {
                ipc.send('storage.update-section', {
                    path,
                    section: 'lens.observers',
                    values: Object.fromEntries(LENS_EXTRA_OBSERVERS.map((name) => [name, capture.all]))
                });
            }
            if (savedCapture?.dumps !== capture.dumps || savedCapture?.keep !== capture.keep) {
                ipc.send('storage.update-section', {
                    path,
                    section: 'app.observers',
                    values: { dump: capture.dumps, original_dump: !capture.dumps || capture.keep }
                });
            }
            savedCapture = { ...capture };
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
            if (progress.log) state.log.push(progress.log);
            if (!progress.step) return;
            state.items[progress.step as InstallStep] = progress.state === 'done' ? 'ok' : 'running';
            state.command = progress.command ?? '';
        });

        ipc.on('xdebug:setup-progress', (_event, steps: WizardStep[]) => {
            if (state.xdebug.status === 'running') state.xdebug.steps = steps;
        });
    };

    return {
        ...toRefs(state),
        view,
        active,
        busy,
        canSetUp,
        celebrating,
        kind,
        manualKind,
        requireCommand,
        itemKeys,
        readyCount,
        installing,
        installed,
        loadingPlugins,
        saving,
        init,
        start,
        skip,
        waitForFirstDump,
        intercept,
        choose,
        install,
        testConnection,
        openTools,
        saveTools,
        installXdebug
    };
});
