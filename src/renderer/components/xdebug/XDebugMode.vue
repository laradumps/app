<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import hljs from 'highlight.js/lib/core';
import tippy, { delegate } from 'tippy.js';
import 'tippy.js/dist/tippy.css';
import 'tippy.js/themes/light-border.css';
import 'tippy.js/themes/light.css';
import XDebugPropertyNode from '@/components/xdebug/XDebugPropertyNode.vue';
import SvgXDebug from '@/components/svg/SvgXDebug.vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import { useXDebug } from '@/store/xdebug';
import { useXdebugSetup } from '@/composables/useXdebugSetup';
import IconContinue from '@/components/Icons/IconContinue.vue';
import IconStepOver from '@/components/Icons/IconStepOver.vue';
import IconStepInto from '@/components/Icons/IconStepInto.vue';
import IconStop from '@/components/Icons/IconStop.vue';
import SplitPanes from '@ui/components/SplitPanes.vue';
import { useI18n } from 'vue-i18n';
import { escapeHtml } from '@ui/utils/helpers';
import { encodeBase64, formatValue, parseProperty, quoteArg } from './dbgp';
import { appPlatform } from '../../../shared/platform';

const xDebugStore = useXDebug();
const xdebugSetup = useXdebugSetup();
const i18n = useI18n();

const openSetupWizard = () => {
    const projectPath = xDebugStore.current.project_path ?? '';
    void xdebugSetup.checkOrPrompt(
        projectPath,
        () => {
            window.ipcRenderer.send('main:setting-get-xdebug-environments', projectPath);
        },
        true
    );
};

const root = ref(null);
const error = ref('');
const evaluate = ref('');
const lines = ref([]);
const variables = ref([]);
const openVariables = ref({});
const currentLine = ref(0);
const currentFileName = ref('');
const running = ref(false);
const breakpoints = ref([]);
const inspectorTab = ref('variables');
const evalHistory = ref([]);

const paused = computed(() => currentFileName.value !== '');

let active = false;
let nextId = 1;
const pending = new Map();
const engineBreakpoints = new Map();
const hiddenIdeBreakpoints = new Set();

const toLocal = (uri) => {
    const { workdir, project_path } = xDebugStore.current;
    return workdir ? uri.replace(workdir, project_path) : uri;
};

const toRemote = (uri) => {
    const { workdir, project_path } = xDebugStore.current;
    return workdir ? uri.replace(project_path, workdir) : uri;
};

const currentFileUrl = computed(() => toLocal(currentFileName.value));

const relativeFileName = computed(() =>
    currentFileUrl.value.replace(/^file:\/\//, '').replace(xDebugStore.current.project_path, '')
);

const statusLabel = computed(() => {
    if (running.value) return 'Running…';
    if (paused.value) return 'Paused';

    return `Listening on :${xDebugStore.current.client_port}`;
});

const openXDebugLink = () => {
    window.ipcRenderer.send('main:openLink', 'https://xdebug.org');
};

const command = (name, args = '') => {
    const id = String(nextId++);
    window.ipcRenderer.send('send-xdebug-command', `${name} -i ${id} ${args}`.trim());

    return new Promise((resolve) => pending.set(id, resolve));
};

const getProperty = async (fullname) => {
    const response = await command('property_get', `-n ${quoteArg(fullname)} -m 0`);
    const property = response.getElementsByTagName('property')[0];

    return property ? parseProperty(property) : null;
};

provide('xdebug:get-property', getProperty);

const handleResponse = (_, xml) => {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');

    const init = doc.getElementsByTagName('init')[0];
    if (init) return startSession(init.getAttribute('fileuri'));

    const response = doc.getElementsByTagName('response')[0];
    const id = response?.getAttribute('transaction_id');

    pending.get(id)?.(response);
    pending.delete(id);
};

const startSession = (fileuri) => {
    pending.clear();
    engineBreakpoints.clear();
    running.value = false;

    if (fileuri?.includes('phpcs')) return command('detach');

    active = true;
    command('feature_set', '-n max_children -v 100');
    syncBreakpoints();
    resume('run');
};

const resume = async (name) => {
    running.value = true;
    const response = await command(name);
    running.value = false;

    const status = response.getAttribute('status');

    if (status === 'stopping') {
        handleStop();
        return command('run');
    }

    if (status !== 'break') return handleStop();

    window.ipcRenderer.send('main:show');

    const message = response.getElementsByTagName('xdebug:message')[0];
    await showFile(message.getAttribute('filename'), Number(message.getAttribute('lineno')));

    const context = await command('context_get');
    variables.value = Array.from(context.children).map(parseProperty);

    await nextTick();
    document.getElementById('trace-line')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

const stop = () => {
    command('stop').then(() => command('run'));
    handleStop();
};

const showFile = async (filename, line) => {
    currentFileName.value = filename;
    currentLine.value = line;

    try {
        const path = toLocal(filename).replace(appPlatform === 'win32' ? 'file:///' : 'file://', '');
        lines.value = (await window.ipcRenderer.invoke('read-file', path)).split('\n');
    } catch (e) {
        error.value = e.message;
        modal_error.showModal();
    }
};

const handleStop = () => {
    active = false;
    running.value = false;
    variables.value = [];
    lines.value = [];
    currentLine.value = 0;
    currentFileName.value = '';
};

const showProperty = async (title, name, args) => {
    inspectorTab.value = 'evaluate';
    const entry = { id: Date.now() + Math.random(), title, tree: [], error: '', loading: true };
    evalHistory.value = [entry, ...evalHistory.value].slice(0, 20);

    const response = await command(name, args);
    const property = response.getElementsByTagName('property')[0];

    entry.loading = false;
    if (!property) {
        entry.error = response.getElementsByTagName('error')[0]?.textContent ?? 'Evaluation failed';
        evalHistory.value = [...evalHistory.value];
        return;
    }

    const node = parseProperty(property);
    entry.tree = node.children.length ? node.children : [node];
    evalHistory.value = [...evalHistory.value];
};

const inspect = (name) => showProperty(name, 'property_get', `-n ${quoteArg(name)} -m 0`);

const evaluateExpression = () => {
    const expr = evaluate.value.trim();
    if (expr) showProperty(expr, 'eval', `-- ${encodeBase64(expr)}`);
};

const removeBreakpointItem = (bp) => {
    const index = breakpoints.value.findIndex((item) => breakpointKey(item) === breakpointKey(bp));
    if (index === -1) return;
    const [removed] = breakpoints.value.splice(index, 1);
    if (!removed.manual) hiddenIdeBreakpoints.add(breakpointKey(removed));
};

const shortBreakpointLabel = (bp) => {
    const cleaned = String(bp.url ?? '')
        .replace(/^file:\/\//, '')
        .replace(xDebugStore.current.project_path ?? '', '')
        .replace(/^[\\/]+/, '');
    return `${cleaned || bp.url}:${bp.line}`;
};

const toggleVariable = (name) => {
    openVariables.value = { ...openVariables.value, [name]: !openVariables.value[name] };
};

const highlightedLines = computed(() => lines.value.map((line) => hljs.highlight(line, { language: 'php' }).value));

const variableMatcher = computed(() => {
    const names = variables.value
        .map((variable) => variable.name.replace(/[-\/\\^$.*+?()[\]{}|]/g, '\\$&'))
        .sort((a, b) => b.length - a.length);

    return names.length ? new RegExp(`(${names.join('|')})(?!\\w)`, 'g') : null;
});

const withVariables = (html) => {
    if (!variableMatcher.value) return html;

    return html.replace(variableMatcher.value, (name) => {
        const variable = variables.value.find((v) => v.name === name);
        const value = formatValue(variable);
        const classes = variable.type === 'uninitialized' ? 'opacity-60 line-through' : 'cursor-pointer font-normal';
        const tooltip = value !== null ? ` data-tippy-content="${escapeHtml(`${variable.type}: ${value}`)}"` : '';

        return `<span class="highlight ${classes}" data-variable="${name}"${tooltip}>${name}</span>`;
    });
};

const handleCodeClick = (event) => {
    const name = event.target.closest('.cursor-pointer[data-variable]')?.dataset.variable;
    if (name) inspect(name);
};

const handleSelectText = () => {
    evaluate.value = window.getSelection().toString().trim();
};

const SHORTCUTS = { F5: 'run', F8: 'step_over', F7: 'step_into' };

const handleKeyboardEvent = (event) => {
    if (!paused.value || running.value) return;
    if (event.key === 'F2') return stop();
    if (SHORTCUTS[event.key]) resume(SHORTCUTS[event.key]);
};

const handleError = (_, err) => {
    error.value = err;
    console.error(err);
    handleStop();
};

const handleCommandError = (_, args) => {
    console.error('Xdebug command error:', args.error);
    handleStop();
};

const disconnect = () => {
    xDebugStore.current = {};
    window.ipcRenderer.send('disconnect-xdebug');
    modal_error.close();
};

const breakpointKey = ({ url, line }) => `${url}:${line}`;

const hasBreakpoint = (line) => breakpoints.value.some((bp) => bp.url === currentFileUrl.value && bp.line === line);

const toggleBreakpoint = (line) => {
    const breakpoint = { url: currentFileUrl.value, line, enabled: true, manual: true };
    const index = breakpoints.value.findIndex((bp) => breakpointKey(bp) === breakpointKey(breakpoint));

    if (index === -1) {
        hiddenIdeBreakpoints.delete(breakpointKey(breakpoint));
        breakpoints.value.push(breakpoint);
        return;
    }

    const [removed] = breakpoints.value.splice(index, 1);
    if (!removed.manual) hiddenIdeBreakpoints.add(breakpointKey(removed));
};

const setIdeBreakpoints = (_, list = []) => {
    const ide = list.filter((bp) => !hiddenIdeBreakpoints.has(breakpointKey(bp)));
    const ideKeys = new Set(ide.map(breakpointKey));

    breakpoints.value = [...ide, ...breakpoints.value.filter((bp) => bp.manual && !ideKeys.has(breakpointKey(bp)))];
};

const syncBreakpoints = () => {
    if (!active) return;

    const wanted = new Set(breakpoints.value.map(breakpointKey));

    for (const [key, id] of engineBreakpoints) {
        if (wanted.has(key)) continue;
        engineBreakpoints.delete(key);
        if (id) command('breakpoint_remove', `-d ${id}`);
    }

    for (const breakpoint of breakpoints.value) {
        const key = breakpointKey(breakpoint);
        if (engineBreakpoints.has(key)) continue;

        engineBreakpoints.set(key, null);
        command('breakpoint_set', `-t line -f ${quoteArg(toRemote(breakpoint.url))} -n ${breakpoint.line}`).then(
            (response) => {
                const id = response.getAttribute('id');
                if (engineBreakpoints.has(key)) engineBreakpoints.set(key, id);
                else if (id) command('breakpoint_remove', `-d ${id}`);
            }
        );
    }
};

watch(breakpoints, syncBreakpoints, { deep: true });

let tooltips = [];

onMounted(async () => {
    window.ipcRenderer.on('xdebug-response', handleResponse);
    window.ipcRenderer.on('xdebug-error', handleError);
    window.ipcRenderer.on('send-command-error', handleCommandError);
    window.ipcRenderer.on('xdebug-breakpoints', setIdeBreakpoints);
    window.addEventListener('keydown', handleKeyboardEvent);

    tooltips = [
        ...tippy('.xdebug-controls [data-tippy-content]', {
            theme: 'ld',
            placement: 'bottom',
            delay: [150, 0],
            appendTo: () => document.body
        }),
        delegate(root.value, {
            target: '.hljs [data-tippy-content]',
            allowHTML: false,
            theme: 'ld',
            placement: 'top',
            offset: [0, 6],
            appendTo: () => document.body
        })
    ];

    setIdeBreakpoints(null, await window.ipcRenderer.invoke('xdebug:get-breakpoints'));
});

onBeforeUnmount(() => {
    window.ipcRenderer.removeListener('xdebug-response', handleResponse);
    window.ipcRenderer.removeListener('xdebug-error', handleError);
    window.ipcRenderer.removeListener('send-command-error', handleCommandError);
    window.ipcRenderer.removeListener('xdebug-breakpoints', setIdeBreakpoints);
    window.removeEventListener('keydown', handleKeyboardEvent);
    tooltips.forEach((tooltip) => tooltip.destroy());
});
</script>
<template>
    <div
        ref="root"
        class="absolute inset-0 flex flex-col bg-base-100"
    >
        <div class="flex min-h-0 flex-1 flex-col">
            <!-- Xdebug Toolbar (40px, aligned with Queries & Logs) -->
            <div
                class="xdebug-controls @container flex h-10 shrink-0 items-center gap-2.5 border-b border-base-content/10 px-3.5 text-xs"
            >
                <div
                    class="inline-flex h-7 items-stretch rounded-md border border-base-content/15 bg-base-content/[0.03] overflow-hidden"
                >
                    <button
                        type="button"
                        class="xdebug-btn"
                        @click="resume('run')"
                        :disabled="!paused || running"
                        data-tippy-content="Continue (F5)"
                    >
                        <IconContinue class="size-3.5 text-success" />
                        <span class="xdebug-btn-label @max-3xl:hidden">Continue</span>
                        <kbd class="xdebug-kbd @max-3xl:hidden">F5</kbd>
                    </button>

                    <button
                        type="button"
                        class="xdebug-btn border-l border-base-content/12"
                        @click="resume('step_over')"
                        :disabled="!paused || running"
                        data-tippy-content="Step Over (F8)"
                    >
                        <IconStepOver class="size-3.5 text-info" />
                        <span class="xdebug-btn-label @max-3xl:hidden">Step over</span>
                        <kbd class="xdebug-kbd @max-3xl:hidden">F8</kbd>
                    </button>

                    <button
                        type="button"
                        class="xdebug-btn border-l border-base-content/12"
                        @click="resume('step_into')"
                        :disabled="!paused || running"
                        data-tippy-content="Step Into (F7)"
                    >
                        <IconStepInto class="size-3.5 text-warning" />
                        <span class="xdebug-btn-label @max-3xl:hidden">Step into</span>
                        <kbd class="xdebug-kbd @max-3xl:hidden">F7</kbd>
                    </button>

                    <button
                        type="button"
                        class="xdebug-btn border-l border-base-content/12"
                        @click="stop"
                        :disabled="!paused || running"
                        data-tippy-content="Stop (F2)"
                    >
                        <IconStop class="size-3.5 text-error" />
                        <span class="xdebug-btn-label @max-3xl:hidden">Stop</span>
                        <kbd class="xdebug-kbd @max-3xl:hidden">F2</kbd>
                    </button>
                </div>

                <div
                    class="inline-flex h-6 min-w-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-ld-xs"
                    :class="
                        running
                            ? 'border-info/30 bg-info/12 text-info'
                            : paused
                              ? 'border-warning/30 bg-warning/12 text-warning'
                              : 'border-success/25 bg-success/10 text-success'
                    "
                    :title="`${xDebugStore.current.client_host}:${xDebugStore.current.client_port}`"
                >
                    <span
                        class="size-1.5 shrink-0 rounded-full"
                        :class="running ? 'bg-info animate-pulse' : paused ? 'bg-warning' : 'bg-success animate-pulse'"
                    ></span>
                    <span class="truncate">{{
                        paused ? `Paused · ${relativeFileName.split(/[\\/]/).pop()}:${currentLine}` : statusLabel
                    }}</span>
                </div>

                <div class="ml-auto flex shrink-0 items-center gap-1.5">
                    <button
                        type="button"
                        class="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md border border-base-content/15 bg-base-content/[0.03] px-2.5 text-ld-xs font-medium text-base-content/70 hover:bg-base-content/[0.07] hover:text-base-content cursor-pointer transition-colors"
                        @click="openSetupWizard"
                    >
                        Setup Wizard
                    </button>
                    <button
                        type="button"
                        class="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md border border-base-content/15 bg-base-content/[0.03] px-2.5 text-ld-xs font-medium text-base-content/70 hover:border-error/35 hover:bg-error/10 hover:text-error cursor-pointer transition-colors"
                        @click="disconnect"
                    >
                        Disconnect
                    </button>
                </div>
            </div>

            <div class="flex min-h-0 flex-1 flex-col text-xs">
                <!-- Waiting / Listening state -->
                <div
                    v-if="!paused"
                    class="flex min-h-0 flex-1 overflow-auto px-4 py-6"
                >
                    <div class="m-auto flex w-full max-w-md select-none flex-col items-center gap-5 text-sm">
                        <div class="flex flex-col items-center gap-2 text-center">
                            <SvgXDebug />
                            <div class="text-ld-lg font-semibold text-base-content">Waiting for Xdebug connection</div>
                            <span class="text-xs text-base-content/50">
                                <span
                                    class="text-info hover:underline cursor-pointer"
                                    @click="openXDebugLink"
                                    >xdebug.org</span
                                >
                                · listening on
                                <code class="rounded bg-base-content/8 px-1.5 py-px font-mono text-ld-xs text-base-content/80"
                                    >{{ xDebugStore.current.client_host }}:{{ xDebugStore.current.client_port }}</code
                                >
                            </span>
                        </div>

                        <ol
                            class="w-full space-y-3.5 rounded-lg border border-base-content/10 bg-base-200/80 p-4 text-ld-md leading-relaxed text-base-content/70"
                        >
                            <li class="flex gap-3">
                                <span
                                    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-base-content/10 font-mono text-ld-xs font-semibold text-base-content"
                                    >1</span
                                >
                                <div class="space-y-1">
                                    <p class="font-semibold text-base-content">Pause your code</p>
                                    <p>
                                        {{ i18n.t('doc.add') }}
                                        <code
                                            class="rounded border border-base-content/10 bg-base-content/[0.05] px-1.5 py-px font-mono text-ld-xs text-base-content"
                                            >xdebug_break()</code
                                        >
                                        {{ i18n.t('doc.in_any_line_of_code') }}, or set a breakpoint in PhpStorm (read
                                        from
                                        <code
                                            class="rounded border border-base-content/10 bg-base-content/[0.05] px-1.5 py-px font-mono text-ld-xs text-base-content"
                                            >.idea/workspace.xml</code
                                        >).
                                    </p>
                                </div>
                            </li>
                            <li class="flex gap-3">
                                <span
                                    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-base-content/10 font-mono text-ld-xs font-semibold text-base-content"
                                    >2</span
                                >
                                <div class="space-y-1">
                                    <p class="font-semibold text-base-content">Start the request with Xdebug</p>
                                    <p>
                                        Append
                                        <code
                                            class="rounded border border-base-content/10 bg-base-content/[0.05] px-1.5 py-px font-mono text-ld-xs text-base-content"
                                            >?XDEBUG_TRIGGER=1</code
                                        >
                                        to the URL, or click Debug in the JetBrains browser extension.
                                    </p>
                                </div>
                            </li>
                        </ol>

                        <div class="flex flex-col items-center gap-2 text-ld-xs text-base-content/55">
                            <div class="flex flex-wrap justify-center gap-x-3.5 gap-y-1.5">
                                <span
                                    ><kbd
                                        class="mr-1 rounded border border-base-content/15 bg-base-200 px-1.5 py-0.5 font-mono text-ld-2xs text-base-content"
                                        >F5</kbd
                                    >Continue</span
                                >
                                <span
                                    ><kbd
                                        class="mr-1 rounded border border-base-content/15 bg-base-200 px-1.5 py-0.5 font-mono text-ld-2xs text-base-content"
                                        >F8</kbd
                                    >Step over</span
                                >
                                <span
                                    ><kbd
                                        class="mr-1 rounded border border-base-content/15 bg-base-200 px-1.5 py-0.5 font-mono text-ld-2xs text-base-content"
                                        >F7</kbd
                                    >Step into</span
                                >
                                <span
                                    ><kbd
                                        class="mr-1 rounded border border-base-content/15 bg-base-200 px-1.5 py-0.5 font-mono text-ld-2xs text-base-content"
                                        >F2</kbd
                                    >Stop</span
                                >
                            </div>
                            <span class="text-base-content/40">Click a line number to toggle a breakpoint.</span>
                        </div>
                    </div>
                </div>

                <!-- Active Debugging Split Pane -->
                <div
                    v-else
                    class="xdebug flex min-h-0 w-full flex-1"
                >
                    <SplitPanes
                        orientation="vertical"
                        :initial-split="58"
                    >
                        <template #pane-a>
                            <div
                                class="flex h-[2.125rem] shrink-0 items-center justify-between gap-2 border-b border-base-content/10 bg-base-200/45 px-3 text-ld-xs text-base-content/70"
                                :title="`${currentFileName}:${currentLine}`"
                            >
                                <span class="truncate font-mono text-base-content/90"
                                    >{{ relativeFileName }}<span class="text-base-content/40">:{{ currentLine }}</span></span
                                >
                                <span class="hidden sm:inline shrink-0 text-ld-xs text-base-content/40"
                                    >Click line # for breakpoint · Click $var to evaluate</span
                                >
                            </div>

                            <div class="pane-code-container min-h-0 flex-1 overflow-auto py-1.5">
                                <div
                                    v-for="(html, index) in highlightedLines"
                                    :key="`${index}-${currentFileName}`"
                                    class="flex items-center px-2 font-mono text-ld-md leading-[1.65] hover:bg-base-content/[0.04] group/line"
                                    :class="{
                                        'bg-warning/14 shadow-[inset_2px_0_0_var(--color-warning)]':
                                            index + 1 === currentLine
                                    }"
                                    :id="index + 1 === currentLine ? 'trace-line' : null"
                                >
                                    <span
                                        class="w-3 shrink-0 text-ld-2xs text-warning select-none"
                                        aria-hidden="true"
                                        >{{ index + 1 === currentLine ? '▶' : '' }}</span
                                    >
                                    <DumpLink
                                        class="flex font-normal h-full text-xs cursor-pointer"
                                        :label="String(index + 1)"
                                        :show-icon="true"
                                        :breakpoint="hasBreakpoint(index + 1)"
                                        :ide-handler="{
                                            workdir: xDebugStore.current.workdir,
                                            project_path: xDebugStore.current.project_path,
                                            real_path: currentFileName.replace('file://', ''),
                                            line: index + 1,
                                            class_name: '',
                                            separator: xDebugStore.current.separator,
                                            wsl_config: xDebugStore.current.wsl_config
                                        }"
                                        @click="!$event.target.closest('a') && toggleBreakpoint(index + 1)"
                                    />

                                    <span
                                        class="language-php whitespace-pre hljs h-full"
                                        v-html="withVariables(html)"
                                        @click="handleCodeClick"
                                        @mouseup="handleSelectText"
                                    ></span>
                                </div>
                            </div>
                        </template>

                        <template #pane-b>
                            <div
                                class="flex h-[2.125rem] shrink-0 items-center gap-1 border-b border-base-content/10 bg-base-200/45 px-2.5"
                            >
                                <button
                                    type="button"
                                    class="inline-flex items-center gap-1.5 rounded-ld-sm border px-2 py-0.5 text-ld-xs font-medium cursor-pointer transition-colors"
                                    :class="
                                        inspectorTab === 'variables'
                                            ? 'border-base-content/15 bg-base-content/10 text-base-content'
                                            : 'border-transparent text-base-content/55 hover:bg-base-content/[0.05] hover:text-base-content'
                                    "
                                    @click="inspectorTab = 'variables'"
                                >
                                    <span>Variables</span>
                                    <span class="font-mono text-ld-2xs opacity-65">{{ variables.length }}</span>
                                </button>
                                <button
                                    type="button"
                                    class="inline-flex items-center gap-1.5 rounded-ld-sm border px-2 py-0.5 text-ld-xs font-medium cursor-pointer transition-colors"
                                    :class="
                                        inspectorTab === 'evaluate'
                                            ? 'border-base-content/15 bg-base-content/10 text-base-content'
                                            : 'border-transparent text-base-content/55 hover:bg-base-content/[0.05] hover:text-base-content'
                                    "
                                    @click="inspectorTab = 'evaluate'"
                                >
                                    <span>Evaluate</span>
                                    <span
                                        v-if="evalHistory.length"
                                        class="font-mono text-ld-2xs opacity-65"
                                        >{{ evalHistory.length }}</span
                                    >
                                </button>
                                <button
                                    type="button"
                                    class="inline-flex items-center gap-1.5 rounded-ld-sm border px-2 py-0.5 text-ld-xs font-medium cursor-pointer transition-colors"
                                    :class="
                                        inspectorTab === 'breakpoints'
                                            ? 'border-base-content/15 bg-base-content/10 text-base-content'
                                            : 'border-transparent text-base-content/55 hover:bg-base-content/[0.05] hover:text-base-content'
                                    "
                                    @click="inspectorTab = 'breakpoints'"
                                >
                                    <span>Breakpoints</span>
                                    <span class="font-mono text-ld-2xs opacity-65">{{ breakpoints.length }}</span>
                                </button>
                            </div>

                            <!-- Variables Tab -->
                            <div
                                v-if="inspectorTab === 'variables'"
                                class="xdebug-variables min-h-0 flex-1 overflow-auto p-2 font-mono text-xs"
                            >
                                <div
                                    v-for="property in variables"
                                    :key="property.name"
                                >
                                    <div
                                        :class="{
                                            'cursor-pointer': property.numchildren > 0,
                                            'flex-wrap': !property.numchildren,
                                            'bg-base-content/[0.05] border-l-warning': openVariables[property.name]
                                        }"
                                        class="flex items-center gap-1.5 rounded-md border-l-2 border-transparent px-2 py-1.5 hover:bg-base-content/[0.04] transition-colors"
                                        @click="property.numchildren > 0 && toggleVariable(property.name)"
                                    >
                                        <span class="w-3 text-center text-ld-2xs text-base-content/40 select-none">{{
                                            property.numchildren > 0 ? (openVariables[property.name] ? '▾' : '▸') : ''
                                        }}</span>
                                        <span
                                            :class="{ 'opacity-50 line-through': property.type === 'uninitialized' }"
                                            class="variable-name"
                                            >{{ property.name }}</span
                                        >
                                        <span class="min-w-0 truncate text-ld-xs text-base-content/45">
                                            {{ '{' + (property.classname ?? property.type) + '}' }}
                                        </span>
                                        <span
                                            v-if="formatValue(property) !== null"
                                            class="truncate"
                                        >
                                            <span class="text-base-content/35">= </span>
                                            <span class="text-success">{{ formatValue(property) }}</span>
                                        </span>
                                    </div>

                                    <div
                                        v-if="openVariables[property.name]"
                                        class="ml-4 border-l border-base-content/10 pl-2"
                                    >
                                        <XDebugPropertyNode
                                            v-for="child in property.children"
                                            :key="child.fullname"
                                            :property="child"
                                        />
                                    </div>
                                </div>
                            </div>

                            <!-- Inline Evaluate Tab (no blocking modal!) -->
                            <div
                                v-else-if="inspectorTab === 'evaluate'"
                                class="min-h-0 flex-1 overflow-auto p-2.5 flex flex-col gap-2"
                            >
                                <div class="flex items-center gap-1.5">
                                    <input
                                        type="text"
                                        v-model="evaluate"
                                        @keydown.enter="evaluateExpression"
                                        placeholder="Evaluate PHP expression (Enter)"
                                        class="flex-1 min-w-0 h-7 px-2.5 rounded-md border border-base-content/15 bg-base-200 font-mono text-xs text-base-content outline-none focus:border-primary"
                                    />
                                    <button
                                        type="button"
                                        class="h-7 px-2.5 rounded-md border border-primary/35 bg-primary/12 text-ld-xs font-medium text-primary hover:bg-primary/20 cursor-pointer transition-colors"
                                        :disabled="!evaluate.trim()"
                                        @click="evaluateExpression"
                                    >
                                        Run
                                    </button>
                                </div>

                                <div
                                    v-if="evalHistory.length === 0"
                                    class="py-6 text-center text-ld-xs text-base-content/45"
                                >
                                    Type an expression above or click any <span class="font-mono text-info">$variable</span> in the code.
                                </div>

                                <div
                                    v-for="item in evalHistory"
                                    :key="item.id"
                                    class="rounded-lg border border-base-content/10 bg-base-200/75 p-2.5 font-mono text-ld-xs"
                                >
                                    <div class="mb-1 text-base-content/55">› {{ item.title }}</div>
                                    <div
                                        v-if="item.loading"
                                        class="text-base-content/40"
                                    >
                                        Evaluating…
                                    </div>
                                    <div
                                        v-else-if="item.error"
                                        class="text-error break-all"
                                    >
                                        {{ item.error }}
                                    </div>
                                    <div
                                        v-else
                                        class="overflow-x-auto"
                                    >
                                        <XDebugPropertyNode
                                            v-for="property in item.tree"
                                            :key="property.fullname ?? property.name"
                                            :property="property"
                                        />
                                    </div>
                                </div>
                            </div>

                            <!-- Breakpoints Tab -->
                            <div
                                v-else
                                class="min-h-0 flex-1 overflow-auto p-2.5 space-y-1 font-mono text-ld-xs"
                            >
                                <div
                                    v-if="breakpoints.length === 0"
                                    class="py-6 text-center font-sans text-base-content/45"
                                >
                                    No breakpoints set. Click a line number in the code to add one.
                                </div>
                                <div
                                    v-for="bp in breakpoints"
                                    :key="breakpointKey(bp)"
                                    class="flex items-center justify-between gap-2 rounded-md border border-base-content/8 bg-base-200/60 px-2.5 py-1.5"
                                >
                                    <span class="flex items-center gap-2 min-w-0">
                                        <span class="size-2 rounded-full bg-error shrink-0"></span>
                                        <span class="truncate text-base-content/85">{{ shortBreakpointLabel(bp) }}</span>
                                    </span>
                                    <button
                                        type="button"
                                        class="shrink-0 rounded border border-base-content/12 px-1.5 py-0.5 font-sans text-ld-2xs text-base-content/60 hover:border-error/35 hover:bg-error/10 hover:text-error cursor-pointer transition-colors"
                                        @click="removeBreakpointItem(bp)"
                                    >
                                        Remove
                                    </button>
                                </div>
                            </div>
                        </template>
                    </SplitPanes>
                </div>
            </div>
        </div>

        <dialog
            id="modal_error"
            class="modal modal-middle"
        >
            <div class="modal-box rounded-lg! border border-base-content/15 bg-base-200 text-sm w-9/12 max-w-2xl space-y-3">
                <h3 class="font-semibold text-error">Error</h3>
                <div class="w-full overflow-auto font-mono text-xs break-all text-base-content/85">
                    {{ error }}
                </div>

                <div class="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                    Did you select the right project?
                </div>

                <div class="modal-action">
                    <form method="dialog">
                        <button
                            class="btn btn-sm"
                            @click="disconnect"
                        >
                            Close
                        </button>
                    </form>
                </div>
            </div>
        </dialog>
    </div>
</template>

<style>
@reference "./../../styles.css";

.variable-name {
    @apply text-info font-medium;
}

.xdebug-btn {
    @apply inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-2.5 text-ld-xs font-medium text-base-content/80 transition-colors cursor-pointer;
}

.xdebug-kbd {
    @apply font-mono text-ld-2xs text-base-content/40;
}

.xdebug-btn:hover:not(:disabled) {
    @apply bg-base-content/[0.06] text-base-content;
}

.xdebug-btn:disabled {
    @apply cursor-not-allowed opacity-35;
}

/* Theme-aware opaque tooltip */
.tippy-box[data-theme~='ld'] {
    background-color: var(--color-base-300);
    color: var(--color-base-content);
    border: 1px solid color-mix(in oklab, var(--color-base-content) 14%, transparent);
    border-radius: 6px;
    font-size: 11px;
    line-height: 1.4;
    padding: 1px 3px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
    word-break: break-all;
}

.tippy-box[data-theme~='ld'] > .tippy-arrow {
    color: var(--color-base-300);
}

.tippy-box[data-theme~='ld'] > .tippy-svg-arrow {
    fill: var(--color-base-300);
}
</style>
