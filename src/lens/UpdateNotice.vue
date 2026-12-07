<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

type UpdatePackage = {
    name: string;
    installed: string;
    installed_ref: string | null;
    latest: string | null;
    latest_ref: string | null;
    behind: boolean;
};
type UpdateReport = { available: boolean; command: string; packages: UpdatePackage[] };
type UpdateState = 'idle' | 'confirm' | 'running' | 'done' | 'failed';

const props = defineProps<{ url: (path: string, query?: string) => string; upward: boolean }>();

const report = ref<UpdateReport | null>(null);
const open = ref(false);
const state = ref<UpdateState>('idle');
const log = ref('');
const error = ref('');
const copied = ref(false);
let poll: ReturnType<typeof setTimeout> | null = null;

const behind = computed(() => report.value?.packages.filter((p) => p.behind) ?? []);
const label = (version: string | null, ref: string | null) =>
    version?.endsWith('-dev') && ref ? `${version} · ${ref.slice(0, 7)}` : (version ?? '?');

const getJson = async (path: string, init?: RequestInit) => {
    const res = await fetch(props.url(path), { ...init, headers: { Accept: 'application/json' }, cache: 'no-store' });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
};

onMounted(async () => {
    try {
        const { ok, data } = await getJson('/updates');
        if (ok) report.value = data as UpdateReport;
        const status = await getJson('/updates/status');
        if (status.ok && status.data.state === 'running') follow();
    } catch {}
});

onUnmounted(() => {
    if (poll) clearTimeout(poll);
});

const follow = () => {
    state.value = 'running';
    open.value = true;
    const tick = async () => {
        try {
            const { ok, data } = await getJson('/updates/status');
            if (ok) {
                log.value = data.log ?? '';
                if (data.state === 'done' || data.state === 'failed') {
                    state.value = data.state;
                    return;
                }
            }
        } catch {}
        poll = setTimeout(tick, 1500);
    };
    tick();
};

const start = async () => {
    error.value = '';
    try {
        const { ok, data } = await getJson('/updates', { method: 'POST' });
        if (!ok || !data.started) {
            error.value = data.error ?? 'The update could not start.';
            return;
        }
        follow();
    } catch {
        error.value = 'The update could not start.';
    }
};

const copy = async () => {
    try {
        await navigator.clipboard.writeText(report.value?.command ?? '');
        copied.value = true;
        setTimeout(() => (copied.value = false), 1500);
    } catch {}
};

const toggle = () => {
    open.value = !open.value;
    if (open.value && state.value === 'idle') state.value = 'confirm';
};

const reload = () => window.location.reload();

const close = () => {
    open.value = false;
    if (state.value === 'confirm') state.value = 'idle';
};
</script>

<template>
    <div
        v-if="report?.available || state === 'running' || state === 'done'"
        class="relative"
        data-lens-part="update-notice"
    >
        <button
            type="button"
            class="flex items-center gap-1.5 px-2 py-1 rounded-md border border-(--lens-accent)/45 bg-(--lens-accent)/10 text-(--lens-accent) text-ld-xs font-medium cursor-pointer whitespace-nowrap hover:bg-(--lens-accent)/18"
            :title="`A newer LaraDumps is on Packagist. ${report?.command ?? ''}`"
            :aria-expanded="open"
            @click="toggle"
        >
            <span
                class="w-1.5 h-1.5 rounded-full bg-(--lens-accent)"
                :class="state === 'running' ? 'animate-pulse' : ''"
            />
            {{ state === 'running' ? 'Updating…' : state === 'done' ? 'Updated' : 'Update available' }}
        </button>

        <div
            v-if="open"
            role="dialog"
            aria-label="LaraDumps update"
            class="absolute right-0 z-40 w-[22rem] max-w-[calc(100vw-1.5rem)] flex flex-col rounded-lg border border-(--lens-line-strong) bg-(--lens-popover) shadow-[0_12px_32px_rgba(0,0,0,0.45)] text-xs text-base-content"
            :class="upward ? 'bottom-[calc(100%+0.375rem)]' : 'top-[calc(100%+0.375rem)]'"
            data-lens-part="update-popover"
            @keydown.esc.stop="close"
        >
            <div class="flex items-center gap-1.5 px-3 py-2 border-b border-line">
                <strong class="font-semibold text-(--lens-strong)">
                    {{
                        state === 'done'
                            ? 'LaraDumps updated'
                            : state === 'failed'
                              ? 'Update failed'
                              : 'New Lens version available'
                    }}
                </strong>
            </div>

            <div class="flex flex-col gap-2 px-3 py-2.5">
                <ul
                    v-if="state === 'confirm' || state === 'idle'"
                    class="flex flex-col gap-1"
                >
                    <li
                        v-for="pkg in behind"
                        :key="pkg.name"
                        class="flex flex-col"
                    >
                        <span class="font-mono text-(--lens-strong)">{{ pkg.name }}</span>
                        <span class="font-mono text-ld-xs text-muted"
                            >{{ label(pkg.installed, pkg.installed_ref) }} →
                            {{ label(pkg.latest, pkg.latest_ref) }}</span
                        >
                    </li>
                </ul>

                <p v-if="state === 'confirm' || state === 'idle'">
                    Update the Composer packages now? This runs in the project folder:
                </p>
                <p v-else-if="state === 'running'">Composer is running. You can keep using the page.</p>
                <p v-else-if="state === 'done'">Reload the page to load the new Lens.</p>
                <p v-else>Composer stopped with an error. Run the command yourself to see the whole output.</p>

                <div class="flex items-center gap-1.5">
                    <code
                        class="flex-1 min-w-0 truncate px-2 py-1 rounded-md bg-(--lens-inset) font-mono text-ld-xs text-(--lens-strong)"
                        >{{ report?.command }}</code
                    >
                    <button
                        type="button"
                        class="px-2 py-1 rounded-md border border-(--lens-line-strong) text-muted hover:text-(--lens-strong) text-ld-xs font-medium cursor-pointer"
                        @click="copy"
                    >
                        {{ copied ? 'Copied' : 'Copy' }}
                    </button>
                </div>

                <pre
                    v-if="log && state !== 'confirm'"
                    class="max-h-40 overflow-auto px-2 py-1.5 rounded-md bg-(--lens-inset) font-mono text-ld-2xs text-muted whitespace-pre-wrap"
                    >{{ log }}</pre>
                <p
                    v-if="error"
                    class="text-error"
                >
                    {{ error }}
                </p>
            </div>

            <div class="flex items-center justify-end gap-1.5 px-3 py-2 border-t border-line">
                <button
                    v-if="state !== 'running'"
                    type="button"
                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) text-muted hover:text-(--lens-strong) text-ld-xs font-medium cursor-pointer"
                    @click="close"
                >
                    {{ state === 'done' ? 'Later' : 'Not now' }}
                </button>
                <button
                    v-if="state === 'confirm' || state === 'idle' || state === 'failed'"
                    type="button"
                    class="px-2.5 py-1 rounded-md bg-(--lens-accent) text-(--lens-warn-content) text-ld-xs font-semibold cursor-pointer"
                    @click="start"
                >
                    {{ state === 'failed' ? 'Try again' : 'Update now' }}
                </button>
                <button
                    v-if="state === 'done'"
                    type="button"
                    class="px-2.5 py-1 rounded-md bg-(--lens-accent) text-(--lens-warn-content) text-ld-xs font-semibold cursor-pointer"
                    @click="reload"
                >
                    Reload page
                </button>
            </div>
        </div>
    </div>
</template>
