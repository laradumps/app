<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { columnsFor, formatCell, pick, type LiveColumn } from '../live';

const props = defineProps<{
    block: {
        kind: 'live';
        title: string | null;
        event: string;
        path: string | null;
        columns: LiveColumn[];
        request: string | null;
    };
}>();

const data = ref<unknown>(undefined);
const updatedAt = ref<number | null>(null);
const silent = ref(false);
const drawerOpen = inject<Ref<boolean>>('lensDrawerOpen', ref(true));
const pageVisible = ref(typeof document === 'undefined' ? true : !document.hidden);
const active = computed(() => drawerOpen.value && pageVisible.value);

let timer: ReturnType<typeof setInterval> | null = null;
let silenceTimer: ReturnType<typeof setTimeout> | null = null;

const onEvent = (event: Event) => {
    data.value = pick((event as CustomEvent).detail, props.block.path);
    updatedAt.value = Date.now();
};

const ask = () => {
    if (active.value && props.block.request) {
        window.dispatchEvent(new CustomEvent(props.block.request));
    }
};

const syncPolling = (isActive: boolean) => {
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
    if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
    }
    if (!isActive) return;
    ask();
    if (props.block.request) timer = setInterval(ask, 1000);
    if (updatedAt.value === null) {
        silenceTimer = setTimeout(() => {
            if (active.value) silent.value = updatedAt.value === null;
        }, 3000);
    }
};

const onVisibilityChange = () => {
    pageVisible.value = !document.hidden;
};

watch(active, (isActive) => syncPolling(isActive));

onMounted(() => {
    window.addEventListener(props.block.event, onEvent);
    document.addEventListener('visibilitychange', onVisibilityChange);
    syncPolling(active.value);
});

onUnmounted(() => {
    window.removeEventListener(props.block.event, onEvent);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    syncPolling(false);
});

const rows = computed(() => (Array.isArray(data.value) ? data.value : []));
const columns = computed(() => columnsFor(rows.value, props.block.columns));
const entries = computed(() =>
    data.value !== null && typeof data.value === 'object' && !Array.isArray(data.value)
        ? Object.entries(data.value as Record<string, unknown>)
        : []
);
const formatFor = (key: string) => props.block.columns.find((c) => c.key === key)?.format ?? null;
const labelFor = (key: string) => props.block.columns.find((c) => c.key === key)?.label ?? key;
</script>

<template>
    <section
        class="rounded-lg border border-line bg-(--lens-inset) overflow-hidden"
        data-lens-part="live-block"
    >
        <div class="flex items-center gap-2 px-3 py-1.5 border-b border-line text-xs font-medium text-muted">
            <span
                class="size-1.5 rounded-full shrink-0"
                :class="updatedAt ? 'bg-(--lens-post)' : 'bg-(--lens-faint)'"
            ></span>
            <span>{{ block.title }}</span>
        </div>
        <p
            v-if="data === undefined"
            class="px-3 py-2 text-xs text-muted"
        >
            <template v-if="silent">
                No <code class="font-mono">{{ block.event }}</code> received in 3s.
            </template>
            <template v-else
                >Waiting for <code class="font-mono">{{ block.event }}</code
                >…</template
            >
        </p>
        <div
            v-else-if="Array.isArray(data) && rows.length > 0"
            class="overflow-x-auto"
        >
            <table class="w-full text-xs">
                <thead>
                    <tr class="text-left text-muted border-b border-(--lens-divider)">
                        <th
                            v-for="column in columns"
                            :key="column.key"
                            class="px-3 py-1.5 font-medium"
                        >
                            {{ column.label }}
                        </th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-(--lens-divider)">
                    <tr
                        v-for="(row, i) in rows"
                        :key="i"
                    >
                        <td
                            v-for="column in columns"
                            :key="column.key"
                            class="px-3 py-1.5 font-mono text-(--lens-strong) tabular-nums break-all"
                        >
                            {{ formatCell(pick(row, column.key), column.format) }}
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p
            v-else-if="Array.isArray(data)"
            class="px-3 py-2 text-xs text-muted"
        >
            None.
        </p>
        <dl
            v-else-if="entries.length > 0"
            class="divide-y divide-(--lens-divider)"
        >
            <div
                v-for="[key, value] in entries"
                :key="key"
                class="grid grid-cols-1 sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5 text-xs"
            >
                <dt class="font-medium text-muted truncate">{{ labelFor(key) }}</dt>
                <dd class="min-w-0 break-words font-mono text-(--lens-strong)">
                    {{ formatCell(value, formatFor(key)) }}
                </dd>
            </div>
        </dl>
        <p
            v-else
            class="px-3 py-2 text-xs font-mono text-(--lens-strong)"
        >
            {{ formatCell(data, null) }}
        </p>
    </section>
</template>
