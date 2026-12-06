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
        activeScreens: screenStore.screens.map((s) => s.screen_name),
        installedThemes: settingsStore.settings.installed_themes,
        projects: storedProjects.value,
        currentScreen: screenStore.screen,
        currentTheme: currentThemeLabel(),
        currentProject: currentProjectStore.projectInfo?.project || currentProjectStore.projectInfo?.path,
        isPaused: pauseStore.is_paused,
        isXdebugConnected: Boolean(xDebugStore.current?.project_path),
        mcpEnabled: settingsStore.settings.mcp_enabled,
        mcpPort: settingsStore.settings.mcp_port,
        actions: {
            clearAll: () => {
                clearTerminalOutputs();
                window.dispatchEvent(new Event('ld-clear-all'));
            },
            togglePause: () => {
                pauseStore.toggle();
            },
            switchScreen: (target: string) => {
                if (target === 'next') {
                    const next = screenStore.getNext(screenStore.screen);
                    if (next) {
                        screenStore.activeScreen(next.screen_name);
                        pushTerminalOutput({
                            command: 'screen next',
                            tone: 'success',
                            lines: [{ text: `✔ Switched to #${next.screen_name}`, tone: 'success' }]
                        });
                    }
                } else if (target === 'prev') {
                    const screens = screenStore.screens;
                    if (screens.length > 0) {
                        const idx = screens.findIndex((s) => s.screen_name === screenStore.screen);
                        const prevIdx = (idx - 1 + screens.length) % screens.length;
                        const prev = screens[prevIdx];
                        if (prev) {
                            screenStore.activeScreen(prev.screen_name);
                            pushTerminalOutput({
                                command: 'screen prev',
                                tone: 'success',
                                lines: [{ text: `✔ Switched to #${prev.screen_name}`, tone: 'success' }]
                            });
                        }
                    }
                } else if (target === 'list') {
                    const names = screenStore.screens.map((s) => s.screen_name).join('  ·  ') || 'home';
                    pushTerminalOutput({
                        command: 'screen list',
                        tone: 'info',
                        lines: [{ text: `Active screens: ${names}`, tone: 'info' }]
                    });
                } else {
                    screenStore.activeScreen(target);
                    pushTerminalOutput({
                        command: `screen ${target}`,
                        tone: 'success',
                        lines: [{ text: `✔ Switched to #${target}`, tone: 'success' }]
                    });
                }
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
                    pushTerminalOutput({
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
                    pushTerminalOutput({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '● Opening Xdebug Setup Wizard...', tone: 'info' }]
                    });
                    return;
                }
                if (action === 'disconnect' || (action === 'toggle' && isConnected)) {
                    xDebugStore.active = false;
                    window.ipcRenderer.send('disconnect-xdebug');
                    pushTerminalOutput({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '○ Xdebug disconnected', tone: 'muted' }]
                    });
                    return;
                }
                if (action === 'connect' || (action === 'toggle' && !isConnected)) {
                    window.dispatchEvent(new Event('ld-toggle-xdebug'));
                    pushTerminalOutput({
                        command: `xdebug ${action}`,
                        tone: 'info',
                        lines: [{ text: '● Checking Xdebug environment...', tone: 'info' }]
                    });
                }
            },
            openSSH: () => {
                window.dispatchEvent(new Event('ld-open-ssh'));
                openSettings();
            },
            openSettings: () => {
                openSettings();
            },
            setFilter: (text: string) => {
                if (!text || text === '--clear') {
                    globalSearch.clear();
                    pushTerminalOutput({
                        command: 'filter --clear',
                        tone: 'info',
                        lines: [{ text: '✔ Search filter cleared', tone: 'info' }]
                    });
                } else {
                    globalSearch.search = text;
                    pushTerminalOutput({
                        command: `filter ${text}`,
                        tone: 'info',
                        lines: [{ text: `✔ Filtering dumps by "${text}"`, tone: 'info' }]
                    });
                }
            },
            setZoom: (factor: number) => {
                if (typeof window !== 'undefined' && window.appZoom) {
                    window.appZoom.set(factor);
                }
            },
            openDocs: () => {
                window.ipcRenderer.send('main:openLink', 'https://laradumps.dev/docs');
            },
            notify: (message, type) => {
                toast.show(message, type);
            },
            print: (entry) => {
                pushTerminalOutput(entry);
            }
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
