<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { RequestRecord } from '../request-tree';
import { methodColor, methodOf, pathOf } from '../RequestList.vue';
import type { HistoryQuery } from '../lens-api';

const props = defineProps<{
    search: (query: HistoryQuery) => Promise<RequestRecord[] | null>;
    clear: () => Promise<boolean>;
}>();
const emit = defineEmits<{ (e: 'open', record: RequestRecord): void }>();

const RANGES: [string, string][] = [
    ['', 'Any time'],
    ['900', 'Last 15 min'],
    ['3600', 'Last hour'],
    ['86400', 'Last 24 hours'],
    ['604800', 'Last 7 days']
];
const STATUSES: [string, string][] = [
    ['', 'Any status'],
    ['2', '2xx'],
    ['3', '3xx'],
    ['4', '4xx'],
    ['5', '5xx']
];

const text = ref('');
const status = ref('');
const range = ref('');
const rows = ref<RequestRecord[]>([]);
const loading = ref(false);
const failed = ref(false);

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const run = async () => {
    const mine = ++seq;
    loading.value = true;
    const found = await props.search({
        q: text.value.trim(),
        status: status.value,
        from: range.value ? Math.floor(Date.now() / 1000) - Number(range.value) : null
    });
    if (mine !== seq) return;
    loading.value = false;
    failed.value = found === null;
    rows.value = found ?? [];
};

watch([text, status, range], () => {
    clearTimeout(timer);
    timer = setTimeout(run, 250);
});
onMounted(run);

const confirming = ref(false);
let confirmTimer: ReturnType<typeof setTimeout> | undefined;
const clearAll = async () => {
    if (!confirming.value) {
        confirming.value = true;
        confirmTimer = setTimeout(() => (confirming.value = false), 3000);
        return;
    }
    clearTimeout(confirmTimer);
    confirming.value = false;
    if (await props.clear()) {
        seq++;
        rows.value = [];
        loading.value = false;
        failed.value = false;
    } else failed.value = true;
};

onUnmounted(() => {
    clearTimeout(timer);
    clearTimeout(confirmTimer);
});

const when = (at: number) =>
    new Date(at * 1000).toLocaleString([], {
        hour12: false,
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
const duration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`);
const statusClass = (code: number) =>
    code >= 500 ? 'text-error' : code >= 400 ? 'text-(--lens-warn)' : code >= 300 ? 'text-muted' : 'text-(--lens-post)';
</script>

<template>
    <div
        class="h-full flex flex-col text-ld-md"
        data-lens-part="history"
    >
        <div class="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2 border-b border-line">
            <input
                v-model="text"
                type="search"
                placeholder="Route, path or method"
                aria-label="Search past requests"
                class="flex-1 min-w-[12rem] h-7 px-2 rounded-md bg-(--lens-inset) border border-line text-xs text-(--lens-strong) placeholder:text-faint outline-none focus:border-(--lens-accent)"
            />
            <select
                v-model="status"
                aria-label="Status"
                class="h-7 px-2 rounded-md bg-(--lens-inset) border border-line text-xs cursor-pointer"
            >
                <option
                    v-for="[value, label] in STATUSES"
                    :key="value"
                    :value="value"
                >
                    {{ label }}
                </option>
            </select>
            <select
                v-model="range"
                aria-label="Time"
                class="h-7 px-2 rounded-md bg-(--lens-inset) border border-line text-xs cursor-pointer"
            >
                <option
                    v-for="[value, label] in RANGES"
                    :key="value"
                    :value="value"
                >
                    {{ label }}
                </option>
            </select>
            <button
                type="button"
                class="h-7 px-2 rounded-md border text-xs cursor-pointer"
                :class="
                    confirming
                        ? 'border-(--lens-error-ring) bg-(--lens-error-soft) text-(--lens-error)'
                        : 'border-line text-muted hover:bg-(--lens-raised) hover:text-(--lens-strong)'
                "
                :title="confirming ? 'Click again to delete every stored request' : 'Delete the stored history'"
                @click="clearAll"
            >
                {{ confirming ? 'Click to confirm' : 'Clear history' }}
            </button>
        </div>

        <div class="flex-1 overflow-auto">
            <p
                v-if="failed"
                class="p-4 text-xs text-error"
            >
                Could not reach the history.
            </p>
            <p
                v-else-if="!rows.length"
                class="p-4 text-xs text-muted"
            >
                {{ loading ? 'Searching…' : 'No past requests match.' }}
            </p>
            <button
                v-for="r in rows"
                :key="r.id"
                type="button"
                class="w-full flex items-center gap-3 px-3 sm:px-4 py-1.5 border-b border-(--lens-divider) text-left text-xs font-mono hover:bg-(--lens-raised) cursor-pointer"
                :title="r.route ?? r.path"
                @click="emit('open', r)"
            >
                <span class="shrink-0 w-32 text-faint tabular-nums">{{ when(r.started_at) }}</span>
                <span
                    class="shrink-0 w-14 font-semibold"
                    :class="methodColor(methodOf(r))"
                    >{{ methodOf(r) }}</span
                >
                <span class="flex-1 min-w-0 truncate text-(--lens-strong)">{{ pathOf(r) }}</span>
                <span
                    v-if="r.route"
                    class="hidden md:inline shrink min-w-0 max-w-[30%] truncate text-faint"
                    >{{ r.route }}</span
                >
                <span
                    class="shrink-0 w-10 text-right tabular-nums"
                    :class="statusClass(r.status)"
                    >{{ r.status }}</span
                >
                <span class="shrink-0 w-16 text-right tabular-nums text-muted">{{ duration(r.duration_ms) }}</span>
            </button>
            <p
                v-if="rows.length >= 200"
                class="p-3 text-ld-xs text-faint"
            >
                Showing the newest 200. Narrow the search to see older ones.
            </p>
        </div>
    </div>
</template>
