export interface TerminalSuggestion {
    value: string;
    label: string;
    description?: string;
    badge?: string;
    isArgument?: boolean;
    hasArgs?: boolean;
    swatch?: string;
}

export interface TerminalOutputLine {
    text: string;
    tone?: 'default' | 'muted' | 'success' | 'info' | 'warning' | 'error';
}

export interface TerminalOutputEntry {
    id: string;
    time: string;
    command: string;
    tone: 'info' | 'success' | 'warning' | 'error';
    lines: TerminalOutputLine[];
}

export interface TerminalContext {
    activeScreens?: string[];
    installedThemes?: { name: string; id?: string; premium?: boolean; colors?: Record<string, string> }[];
    projects?: { project: string; path: string }[];
    currentScreen?: string;
    currentTheme?: string;
    currentProject?: string;
    isPaused?: boolean;
    isXdebugConnected?: boolean;
    mcpEnabled?: boolean;
    mcpPort?: number;
    actions: {
        clearAll: () => void;
        togglePause: () => void;
        switchScreen: (name: string) => void;
        switchTheme: (name: string) => boolean;
        switchProject: (name: string) => boolean;
        toggleAlwaysOnTop: () => void;
        toggleXdebug: (action: string) => void;
        openSSH: () => void;
        openSettings: () => void;
        setFilter: (text: string) => void;
        setZoom: (factor: number) => void;
        openDocs: () => void;
        notify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
        print?: (entry: Omit<TerminalOutputEntry, 'id' | 'time'>) => void;
    };
}

export interface TerminalCommand {
    name: string;
    aliases?: string[];
    description: string;
    usage: string;
    badge?: string;
    getSuggestions?: (arg: string, ctx: TerminalContext) => TerminalSuggestion[];
    execute: (args: string[], rawArgs: string, ctx: TerminalContext) => void | Promise<void>;
}

export const STANDARD_SCREENS = ['home', 'logs', 'time-tracker'];

export const BUILTIN_THEMES = ['dark', 'light', 'dim', 'retro', 'custom'];

const BUILTIN_SWATCHES: Record<string, string> = {
    dark: '#5c9cf5',
    light: '#e5e7eb',
    dim: '#60a5fa',
    retro: '#ef9995',
    custom: '#a855f7'
};

function emitOutput(
    ctx: TerminalContext,
    command: string,
    tone: 'info' | 'success' | 'warning' | 'error',
    lines: TerminalOutputLine[],
    toastMessage?: string
) {
    if (ctx.actions.print) {
        ctx.actions.print({ command, tone, lines });
    } else if (toastMessage) {
        ctx.actions.notify(toastMessage, tone);
    }
}

export class TerminalCliEngine {
    private history: string[] = [];
    private historyIndex = -1;
    private maxHistory = 50;
    private zoomFactor = 1.0;

    readonly commands: TerminalCommand[] = [
        {
            name: 'theme',
            aliases: ['t'],
            description: 'Change application theme',
            usage: 'theme <name>',
            badge: 'ui',
            getSuggestions: (arg, ctx) => {
                const installed = ctx.installedThemes || [];
                const installedSuggestions = installed.map((t) => ({
                    value: t.name,
                    label: t.name,
                    description: t.premium ? 'Pro Theme' : 'Community Theme',
                    badge: t.premium ? 'pro' : 'theme',
                    swatch: t.colors?.['--color-primary'] || t.colors?.['--color-success'] || '#4ec962',
                    isArgument: true
                }));
                const builtinSuggestions = BUILTIN_THEMES.map((b) => ({
                    value: b,
                    label: b,
                    description: 'Default Theme',
                    badge: 'preset',
                    swatch: BUILTIN_SWATCHES[b] || '#737373',
                    isArgument: true
                }));
                const all = [...installedSuggestions, ...builtinSuggestions];
                const search = arg.toLowerCase().trim();
                return all.filter((item) => !search || item.value.toLowerCase().includes(search));
            },
            execute: (args, _raw, ctx) => {
                const nameArg = args.join(' ').trim();
                if (!nameArg) {
                    const msg = 'Usage: theme <name>. Example: theme Terminal';
                    emitOutput(ctx, 'theme', 'warning', [{ text: msg, tone: 'warning' }], msg);
                    return;
                }
                const success = ctx.actions.switchTheme(nameArg);
                if (success) {
                    const msg = `Theme changed to "${nameArg}"`;
                    emitOutput(ctx, `theme ${nameArg}`, 'success', [{ text: `✔ ${msg}`, tone: 'success' }], `Terminal: ${msg}`);
                } else {
                    const msg = `Theme "${nameArg}" not found`;
                    emitOutput(ctx, `theme ${nameArg}`, 'error', [{ text: `✖ ${msg}`, tone: 'error' }], `Terminal: ${msg}`);
                }
            }
        },
        {
            name: 'screen',
            aliases: ['tab', 's'],
            description: 'Switch screen or tab',
            usage: 'screen <name|next|prev|list>',
            badge: 'nav',
            getSuggestions: (arg, ctx) => {
                const active = ctx.activeScreens || [];
                const all = Array.from(new Set([...active, ...STANDARD_SCREENS]));
                const subcommands = ['next', 'prev', 'list'];

                const list = [
                    ...all.map((s) => ({
                        value: s,
                        label: s,
                        description: active.includes(s) ? 'Active screen' : 'Available screen',
                        badge: 'screen',
                        isArgument: true
                    })),
                    ...subcommands.map((cmd) => ({
                        value: cmd,
                        label: cmd,
                        description:
                            cmd === 'next' ? 'Next screen' : cmd === 'prev' ? 'Previous screen' : 'List screens',
                        badge: 'ctrl',
                        isArgument: true
                    }))
                ];

                const search = arg.toLowerCase().trim();
                return list.filter((item) => !search || item.value.toLowerCase().includes(search));
            },
            execute: (args, _raw, ctx) => {
                const target = args[0]?.trim();
                if (!target) {
                    const msg = 'Usage: screen <home|logs|queries|jobs|next|prev|list>';
                    emitOutput(ctx, 'screen', 'warning', [{ text: msg, tone: 'warning' }], msg);
                    return;
                }
                ctx.actions.switchScreen(target);
            }
        },
        {
            name: 'filter',
            aliases: ['find', 'grep'],
            description: 'Filter dumps by keyword or clear filter',
            usage: 'filter <keyword|--clear>',
            badge: 'search',
            getSuggestions: (arg) => {
                const opts = [
                    { value: '--clear', label: '--clear', description: 'Reset search filter', badge: 'flag' },
                    { value: 'error', label: 'error', description: 'Filter error dumps/logs', badge: 'term' },
                    { value: 'select', label: 'select', description: 'Filter SELECT queries', badge: 'term' }
                ];
                const search = arg.toLowerCase().trim();
                return opts
                    .filter((o) => !search || o.value.includes(search))
                    .map((o) => ({ ...o, isArgument: true }));
            },
            execute: (args, _raw, ctx) => {
                const q = args.join(' ').trim();
                ctx.actions.setFilter(q);
            }
        },
        {
            name: 'clear',
            aliases: ['cls', 'c'],
            description: 'Clear all dumps on the active screen',
            usage: 'clear',
            badge: 'action',
            execute: (_args, _raw, ctx) => {
                ctx.actions.clearAll();
                ctx.actions.notify('Terminal: All dumps cleared', 'success');
            }
        },
        {
            name: 'pause',
            aliases: ['resume', 'live', 'p'],
            description: 'Toggle pause / live stream of dumps',
            usage: 'pause',
            badge: 'action',
            execute: (_args, _raw, ctx) => {
                ctx.actions.togglePause();
                // ctx.isPaused is the state before the toggle.
                const msg = ctx.isPaused ? 'Terminal: Live (capturing)' : 'Terminal: Paused incoming payloads';
                emitOutput(
                    ctx,
                    'pause',
                    'info',
                    [{ text: ctx.isPaused ? '● Live stream resumed' : '⏸ Incoming payloads paused', tone: ctx.isPaused ? 'success' : 'warning' }],
                    msg
                );
            }
        },
        {
            name: 'project',
            aliases: ['proj'],
            description: 'Switch active project',
            usage: 'project <name>',
            badge: 'project',
            getSuggestions: (arg, ctx) => {
                const search = arg.toLowerCase().trim();
                return (ctx.projects || [])
                    .filter((p) => !search || p.project.toLowerCase().includes(search))
                    .map((p) => ({
                        value: p.project,
                        label: p.project,
                        description: p.path,
                        badge: 'dir',
                        isArgument: true
                    }));
            },
            execute: (args, _raw, ctx) => {
                const name = args.join(' ').trim();
                if (!name) {
                    const msg = 'Usage: project <name>';
                    emitOutput(ctx, 'project', 'warning', [{ text: msg, tone: 'warning' }], msg);
                    return;
                }
                const success = ctx.actions.switchProject(name);
                if (success) {
                    const msg = `Switched to project "${name}"`;
                    emitOutput(ctx, `project ${name}`, 'success', [{ text: `✔ ${msg}`, tone: 'success' }], `Terminal: ${msg}`);
                } else {
                    const msg = `Project "${name}" not found`;
                    emitOutput(ctx, `project ${name}`, 'error', [{ text: `✖ ${msg}`, tone: 'error' }], `Terminal: ${msg}`);
                }
            }
        },
        {
            name: 'status',
            aliases: ['info'],
            description: 'Show active session telemetry (project, screen, xdebug, mcp)',
            usage: 'status',
            badge: 'sys',
            execute: (_args, _raw, ctx) => {
                const lines: TerminalOutputLine[] = [
                    { text: `project   ${ctx.currentProject || '(none)'}`, tone: 'default' },
                    { text: `screen    #${ctx.currentScreen || 'home'} (${ctx.isPaused ? 'paused' : 'live'})`, tone: ctx.isPaused ? 'warning' : 'success' },
                    { text: `theme     ${ctx.currentTheme || 'Terminal'}`, tone: 'info' },
                    { text: `xdebug    ${ctx.isXdebugConnected ? 'connected' : 'disconnected'}`, tone: ctx.isXdebugConnected ? 'success' : 'muted' },
                    { text: `mcp       ${ctx.mcpEnabled ? `enabled (port ${ctx.mcpPort || 3002})` : 'disabled'}`, tone: ctx.mcpEnabled ? 'success' : 'muted' }
                ];
                emitOutput(ctx, 'status', 'info', lines, `Screen: #${ctx.currentScreen || 'home'} · Theme: ${ctx.currentTheme || 'Terminal'}`);
            }
        },
        {
            name: 'xdebug',
            aliases: ['x'],
            description: 'Toggle, configure, or connect/disconnect Xdebug listener',
            usage: 'xdebug [toggle|connect|disconnect|setup|status]',
            badge: 'debug',
            getSuggestions: (arg) => {
                const opts = ['toggle', 'connect', 'disconnect', 'setup', 'status'];
                const search = arg.toLowerCase().trim();
                return opts
                    .filter((o) => !search || o.includes(search))
                    .map((o) => ({
                        value: o,
                        label: o,
                        description: `Xdebug ${o}`,
                        badge: 'debug',
                        isArgument: true
                    }));
            },
            execute: (args, _raw, ctx) => {
                const action = args[0]?.trim() || 'toggle';
                ctx.actions.toggleXdebug(action);
            }
        },
        {
            name: 'top',
            aliases: ['pin'],
            description: 'Toggle Always On Top window state',
            usage: 'top',
            badge: 'window',
            execute: (_args, _raw, ctx) => {
                ctx.actions.toggleAlwaysOnTop();
                emitOutput(ctx, 'top', 'info', [{ text: '✔ Always On Top toggled', tone: 'info' }], 'Terminal: Always On Top toggled');
            }
        },
        {
            name: 'ssh',
            description: 'Open SSH connection manager',
            usage: 'ssh',
            badge: 'network',
            execute: (_args, _raw, ctx) => {
                ctx.actions.openSSH();
            }
        },
        {
            name: 'mcp',
            description: 'Inspect Model Context Protocol server status',
            usage: 'mcp [status|open]',
            badge: 'ai',
            execute: (_args, _raw, ctx) => {
                const enabled = ctx.mcpEnabled;
                const port = ctx.mcpPort || 3002;
                const msg = enabled
                    ? `MCP Server enabled on port ${port}`
                    : 'MCP Server is disabled (Settings > MCP)';
                emitOutput(ctx, 'mcp', 'info', [{ text: msg, tone: enabled ? 'success' : 'muted' }], `Terminal: ${msg}`);
            }
        },
        {
            name: 'settings',
            aliases: ['config', 'pref'],
            description: 'Open settings page',
            usage: 'settings',
            badge: 'app',
            execute: (_args, _raw, ctx) => {
                ctx.actions.openSettings();
            }
        },
        {
            name: 'zoom',
            description: 'Adjust zoom level (in, out, reset, or factor)',
            usage: 'zoom <in|out|reset|1.0>',
            badge: 'window',
            getSuggestions: (arg) => {
                const presets = ['in', 'out', 'reset', '1.0', '1.1', '1.2', '1.5', '0.8'];
                const search = arg.toLowerCase().trim();
                return presets
                    .filter((p) => !search || p.startsWith(search))
                    .map((p) => ({
                        value: p,
                        label: p,
                        description:
                            p === 'in' ? '+10%' : p === 'out' ? '-10%' : p === 'reset' ? 'Default 100%' : `${p}x`,
                        badge: 'zoom',
                        isArgument: true
                    }));
            },
            execute: (args, _raw, ctx) => {
                const arg = args[0]?.trim() || 'reset';
                if (arg === 'in') this.zoomFactor = Math.min(2.0, this.zoomFactor + 0.1);
                else if (arg === 'out') this.zoomFactor = Math.max(0.5, this.zoomFactor - 0.1);
                else if (arg === 'reset') this.zoomFactor = 1.0;
                else {
                    const parsed = parseFloat(arg);
                    if (!isNaN(parsed) && parsed >= 0.5 && parsed <= 3.0) this.zoomFactor = parsed;
                    else {
                        const msg = 'Invalid zoom. Use: in, out, reset, or e.g. 1.2';
                        emitOutput(ctx, `zoom ${arg}`, 'warning', [{ text: msg, tone: 'warning' }], `Terminal: ${msg}`);
                        return;
                    }
                }
                ctx.actions.setZoom(this.zoomFactor);
                const msg = `Zoom set to ${Math.round(this.zoomFactor * 100)}%`;
                emitOutput(ctx, `zoom ${arg}`, 'info', [{ text: `✔ ${msg}`, tone: 'info' }], `Terminal: ${msg}`);
            }
        },
        {
            name: 'docs',
            description: 'Open LaraDumps documentation in browser',
            usage: 'docs',
            badge: 'help',
            execute: (_args, _raw, ctx) => {
                ctx.actions.openDocs();
                emitOutput(ctx, 'docs', 'info', [{ text: 'Opening https://laradumps.dev/docs ...', tone: 'info' }], 'Terminal: Opening documentation...');
            }
        },
        {
            name: 'help',
            aliases: ['?', 'man'],
            description: 'Display available terminal commands',
            usage: 'help',
            badge: 'help',
            execute: (_args, _raw, ctx) => {
                const lines: TerminalOutputLine[] = this.commands.map((c) => ({
                    text: `${c.usage.padEnd(32)} ${c.description}`,
                    tone: 'default'
                }));
                const list = this.commands.map((c) => c.name).join('  ');
                emitOutput(ctx, 'help', 'info', lines, `Available commands: ${list}`);
            }
        }
    ];

    findCommand(name: string): TerminalCommand | undefined {
        const clean = name.toLowerCase().replace(/^\//, '').trim();
        if (!clean) return undefined;
        return this.commands.find((c) => c.name === clean || c.aliases?.includes(clean));
    }

    /** True when the input starts with `/` or its first word is a known command/alias. */
    isCommandInput(raw: string): boolean {
        const trimmed = raw.trim();
        if (!trimmed) return false;
        if (trimmed.startsWith('/')) return true;
        const firstToken = trimmed.split(/\s+/)[0];
        return Boolean(this.findCommand(firstToken));
    }

    getSuggestionsFor(
        query: string,
        ctx: TerminalContext,
        options: { allowEmpty?: boolean } = {}
    ): TerminalSuggestion[] {
        const hasSlash = query.startsWith('/');
        const prefix = hasSlash ? '/' : '';
        const body = hasSlash ? query.slice(1) : query;

        if (!hasSlash && !body.trim()) {
            if (!options.allowEmpty) return [];
            return this.commands.map((c) => ({
                value: c.name,
                label: c.name,
                description: c.description,
                badge: c.badge || 'cmd',
                hasArgs: Boolean(c.getSuggestions),
                isArgument: false
            }));
        }

        const spaceIndex = body.indexOf(' ');

        if (spaceIndex === -1) {
            const token = body.toLowerCase();
            return this.commands
                .filter((c) => {
                    if (!token) return true;
                    if (hasSlash) {
                        return (
                            c.name.toLowerCase().startsWith(token) ||
                            c.aliases?.some((a) => a.toLowerCase().startsWith(token)) ||
                            c.name.toLowerCase().includes(token)
                        );
                    }
                    // For bare input, require prefix match so free-text dump filters don't hijack autocomplete.
                    return (
                        c.name.toLowerCase().startsWith(token) ||
                        Boolean(c.aliases?.some((a) => a.toLowerCase().startsWith(token)))
                    );
                })
                .map((c) => ({
                    value: `${prefix}${c.name}`,
                    label: `${prefix}${c.name}`,
                    description: c.description,
                    badge: c.badge || 'cmd',
                    hasArgs: Boolean(c.getSuggestions),
                    isArgument: false
                }));
        }

        const cmdName = body.slice(0, spaceIndex);
        const argText = body.slice(spaceIndex + 1);
        const cmd = this.findCommand(cmdName);

        if (cmd && cmd.getSuggestions) {
            const argSuggestions = cmd.getSuggestions(argText, ctx);
            return argSuggestions.map((item) => ({
                value: `${prefix}${cmd.name} ${item.value}`,
                label: item.label,
                description: item.description,
                badge: item.badge || 'arg',
                swatch: item.swatch,
                isArgument: true
            }));
        }

        return [];
    }

    async runCommand(fullInput: string, ctx: TerminalContext): Promise<boolean> {
        const raw = fullInput.trim();
        if (!raw) return false;

        const hasSlash = raw.startsWith('/');
        const body = hasSlash ? raw.slice(1).trim() : raw;
        if (!body) return false;

        const parts = body.split(/\s+/);
        const cmdToken = parts[0];
        const args = parts.slice(1);
        const rawArgs = body.slice(cmdToken.length).trim();

        const cmd = this.findCommand(cmdToken);
        if (!cmd) {
            if (hasSlash) {
                const msg = `Command not found "/${cmdToken}". Type help for all commands.`;
                emitOutput(ctx, raw, 'error', [{ text: `✖ ${msg}`, tone: 'error' }], `Terminal: ${msg}`);
            }
            return false;
        }

        this.pushHistory(raw);

        try {
            await cmd.execute(args, rawArgs, ctx);
            return true;
        } catch (err: any) {
            const msg = `Terminal error: ${err?.message || 'unknown error'}`;
            emitOutput(ctx, raw, 'error', [{ text: `✖ ${msg}`, tone: 'error' }], msg);
            return false;
        }
    }

    pushHistory(cmd: string) {
        this.history = this.history.filter((item) => item !== cmd);
        this.history.push(cmd);
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
        this.historyIndex = -1;
    }

    getHistory(): string[] {
        return [...this.history];
    }

    setHistory(items: string[]) {
        this.history = [...items].slice(-this.maxHistory);
        this.historyIndex = -1;
    }

    navigateHistory(direction: 'up' | 'down'): string | null {
        if (this.history.length === 0) return null;

        if (direction === 'up') {
            if (this.historyIndex === -1) {
                this.historyIndex = this.history.length - 1;
            } else if (this.historyIndex > 0) {
                this.historyIndex--;
            }
        } else if (direction === 'down') {
            if (this.historyIndex !== -1) {
                if (this.historyIndex < this.history.length - 1) {
                    this.historyIndex++;
                } else {
                    this.historyIndex = -1;
                    return '';
                }
            }
        }

        return this.historyIndex >= 0 && this.historyIndex < this.history.length
            ? this.history[this.historyIndex]
            : null;
    }
}
