import { ref } from 'vue';
import { usePausePayloadStore } from '@/store/pauses';
import { useScreenStore } from '@/store/screen';
import { useSettingsStore } from '@ui/stores/settings';
import { useCurrentProject } from '@ui/stores/current-project';
import { useXDebug } from '@/store/xdebug';
import { useToastStore } from '@ui/stores/toast';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { themeName } from '../../shared/theme';
import { openSettings } from '@/composables/usePages';
import { setZoom, zoomFactor } from '@/composables/useZoom';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import {
    TerminalCliEngine,
    type TerminalContext,
    type TerminalSuggestion,
    type TerminalCommand,
    type TerminalOutputEntry,
    BUILTIN_THEMES
} from './terminalCliEngine';

export type { TerminalSuggestion, TerminalCommand, TerminalContext, TerminalOutputEntry };

const HISTORY_STORAGE_KEY = 'ld-terminal-history';
const MAX_OUTPUT_ENTRIES = 20;

// Shared inline output buffer for the Terminal prompt dock.
const terminalOutputs = ref<TerminalOutputEntry[]>([]);

function pushTerminalOutput(entry: Omit<TerminalOutputEntry, 'id' | 'time'>) {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    terminalOutputs.value.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time,
        ...entry
    });
    if (terminalOutputs.value.length > MAX_OUTPUT_ENTRIES) {
        terminalOutputs.value.splice(0, terminalOutputs.value.length - MAX_OUTPUT_ENTRIES);
    }
}

export function clearTerminalOutputs() {
    terminalOutputs.value = [];
}

function loadStoredHistory(): string[] {
    try {
        const stored = localStorage.getItem(HISTORY_STORAGE_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

function saveStoredHistory(items: string[]) {
    try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items));
    } catch {
        // Storage unavailable
    }
}

export function useTerminalCli() {
    const pauseStore = usePausePayloadStore();
    const screenStore = useScreenStore();
    const settingsStore = useSettingsStore();
    const currentProjectStore = useCurrentProject();
    const xDebugStore = useXDebug();
    const toast = useToastStore();
    const globalSearch = useGlobalSearchStore();

    const { isTerminal } = useThemeLayout();

    const output = (entry: Omit<TerminalOutputEntry, 'id' | 'time'>) => {
        if (isTerminal.value) pushTerminalOutput(entry);
        else toast.show(entry.lines.map((line) => line.text.replace(/^[✔✖●○]\s*/u, '')).join(' · '), entry.tone);
    };

    const engine = new TerminalCliEngine();
    engine.setHistory(loadStoredHistory());

    const storedProjects = ref<{ project: string; path: string }[]>([]);

    const fetchProjects = () => {
        if (typeof window !== 'undefined' && window.ipcRenderer) {
            window.ipcRenderer.send('storage.get');
            window.ipcRenderer.once('storage.get.reply', (_event, stored: Record<string, string>) => {
                if (stored && typeof stored === 'object') {
                    storedProjects.value = Object.entries(stored).map(([project, path]) => ({ project, path }));
                }
            });
        }
    };
    fetchProjects();

    const currentThemeLabel = () => {
        const installed = settingsStore.settings.installed_themes || [];
        const active = installed.find((t) => themeName(t.id) === settingsStore.settings.theme);
        return active?.name || settingsStore.settings.theme;
    };

    const buildContext = (): TerminalContext => ({
        activeScreens: screenStore.allVisible().map((s) => s.screen_name),
        installedThemes: settingsStore.settings.installed_themes,
        projects: storedProjects.value,
        currentScreen: screenStore.screen,
        currentTheme: currentThemeLabel(),
        currentProject: currentProjectStore.projectInfo?.project || currentProjectStore.projectInfo?.path,
        isPaused: pauseStore.is_paused,
        isXdebugConnected: Boolean(xDebugStore.current?.project_path),
        mcpEnabled: settingsStore.settings.mcp_enabled,
        mcpPort: settingsStore.settings.mcp_port,
        zoom: zoomFactor(),
        actions: {
            clearAll: () => {
                clearTerminalOutputs();
                window.dispatchEvent(new Event('ld-clear-all'));
            },
            togglePause: () => {
                pauseStore.toggle();
            },
            switchScreen: (target: string) => {
                const names = screenStore.allVisible().map((screen) => screen.screen_name);
                if (target === 'list') {
                    output({
                        command: 'screen list',
                        tone: 'info',
                        lines: [{ text: `Open screens: ${names.join('  ·  ')}`, tone: 'info' }]
                    });
                    return;
                }

                const step = target === 'next' ? 1 : -1;
                const name =
                    target === 'next' || target === 'prev'
                        ? names[(names.indexOf(screenStore.screen) + step + names.length) % names.length]
                        : names.find((open) => open.toLowerCase() === target.toLowerCase());
                if (name) screenStore.activeScreen(name);
                output({
                    command: `screen ${target}`,
                    tone: name ? 'success' : 'error',
                    lines: [
                        name
                            ? { text: `✔ Switched to #${name}`, tone: 'success' }
                            : { text: `✖ Screen "${target}" is not open`, tone: 'error' }
                    ]
                });
            },
            switchTheme: (nameArg: string): boolean => {
                const installed = settingsStore.settings.installed_themes || [];
                const found = installed.find(
                    (t) =>
                        t.name.toLowerCase() === nameArg.toLowerCase() ||
                        t.id.toLowerCase() === nameArg.toLowerCase() ||
                        t.name.toLowerCase().replace(/\s+/g, '-') === nameArg.toLowerCase()
                );
                if (found) {
                    settingsStore.settings.theme = themeName(found.id);
                    settingsStore.update();
                    return true;
                }
                const builtin = BUILTIN_THEMES.find((b) => b.toLowerCase() === nameArg.toLowerCase());
                if (builtin) {
                    settingsStore.settings.theme = builtin;
                    settingsStore.update();
                    return true;
                }
                return false;
            },
            switchProject: (name: string): boolean => {
                fetchProjects();
                const found = storedProjects.value.find(
                    (p) =>
                        p.project.toLowerCase() === name.toLowerCase() ||
                        p.path.toLowerCase().includes(name.toLowerCase())
                );
                if (found) {
                    currentProjectStore.set(found);
                    window.ipcRenderer.send('storage.set-active', found.project);
                    window.ipcRenderer.send('storage.get-environments', found.path);
                    window.ipcRenderer.send('storage.get-yaml', found.path);
                    return true;
                }
                return false;
            },
            toggleAlwaysOnTop: () => {
                window.dispatchEvent(new Event('ld-toggle-always-on-top'));
            },
            toggleXdebug: (action: string) => {
                const isConnected = Boolean(xDebugStore.current?.project_path);
                if (action === 'status') {
                    output({
                        command: 'xdebug status',
                        tone: 'info',
                        lines: [
                            {
                                text: isConnected
                                    ? `● Xdebug connected (${xDebugStore.current.project_path})`
                                    : '○ Xdebug disconnected',
                                tone: isConnected ? 'success' : 'muted'
                            }
                        ]
                    });
                    return;
                }
                if (action === 'setup' || action === 'wizard') {
                    window.dispatchEvent(new Event('ld-open-xdebug-wizard'));
                    output({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '● Opening Xdebug Setup Wizard...', tone: 'info' }]
                    });
                    return;
                }
                if (action === 'disconnect' || (action === 'toggle' && isConnected)) {
                    xDebugStore.active = false;
                    window.ipcRenderer.send('disconnect-xdebug');
                    output({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '○ Xdebug disconnected', tone: 'muted' }]
                    });
                    return;
                }
                if (action === 'connect' || (action === 'toggle' && !isConnected)) {
                    window.dispatchEvent(new Event('ld-toggle-xdebug'));
                    output({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '● Checking Xdebug environment...', tone: 'info' }]
                    });
                }
            },
            openSSH: () => {
                const unhandled = window.dispatchEvent(
                    new CustomEvent('ld-ssh', { detail: { action: 'add' }, cancelable: true })
                );
                if (unhandled) openSettings();
            },
            openSettings: () => {
                openSettings();
            },
            setFilter: (text: string) => {
                if (!text || text === '--clear') {
                    globalSearch.clear();
                    output({
                        command: 'filter --clear',
                        tone: 'info',
                        lines: [{ text: '✔ Search filter cleared', tone: 'info' }]
                    });
                } else {
                    globalSearch.search = text;
                    output({
                        command: `filter ${text}`,
                        tone: 'info',
                        lines: [{ text: `✔ Filtering dumps by "${text}"`, tone: 'info' }]
                    });
                }
            },
            setZoom: (factor: number) => setZoom(factor),
            openDocs: () => {
                window.ipcRenderer.send('main:openLink', 'https://laradumps.dev/docs');
            },
            notify: (message, type) => {
                toast.show(message, type);
            },
            print: isTerminal.value ? output : undefined
        }
    });

    const getSuggestionsFor = (query: string, options?: { allowEmpty?: boolean }): TerminalSuggestion[] => {
        return engine.getSuggestionsFor(query, buildContext(), options);
    };

    const isCommandInput = (query: string): boolean => {
        return engine.isCommandInput(query);
    };

    const runCommand = async (fullInput: string): Promise<boolean> => {
        const result = await engine.runCommand(fullInput, buildContext());
        if (result) {
            saveStoredHistory(engine.getHistory());
        }
        return result;
    };

    const navigateHistory = (direction: 'up' | 'down'): string | null => {
        return engine.navigateHistory(direction);
    };

    const findCommand = (name: string): TerminalCommand | undefined => {
        return engine.findCommand(name);
    };

    return {
        commands: engine.commands,
        outputs: terminalOutputs,
        clearOutputs: clearTerminalOutputs,
        getSuggestionsFor,
        isCommandInput,
        runCommand,
        navigateHistory,
        findCommand
    };
}
