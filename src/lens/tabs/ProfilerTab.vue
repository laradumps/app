<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { formatDuration, legendDotColor, typeLabels } from '../../shared/profile';
import { profileRows, profileTypes, type LensProfile, type ProfileRow } from '../profile';

const props = defineProps<{ profile: LensProfile | null; enabled: boolean }>();
const emit = defineEmits<{ (e: 'settings'): void }>();

const ROW = 24;
const OVERSCAN = 10;

const hidden = ref<Set<string>>(new Set());
const collapsed = ref<Set<string>>(new Set());
const query = ref('');
const selectedId = ref<string | null>(null);
const scrollTop = ref(0);
const viewHeight = ref(360);

watch(
    () => props.profile,
    () => {
        collapsed.value = new Set();
        selectedId.value = null;
    }
);

const types = computed(() => (props.profile ? profileTypes(props.profile) : []));
const rows = computed<ProfileRow[]>(() =>
    props.profile
        ? profileRows(props.profile, { hidden: hidden.value, collapsed: collapsed.value, query: query.value })
        : []
);
const first = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW) - OVERSCAN));
const visible = computed(() =>
    rows.value.slice(first.value, first.value + Math.ceil(viewHeight.value / ROW) + OVERSCAN * 2)
);
const selected = computed(() => props.profile?.entries.find((e) => e.id === selectedId.value) ?? null);
const origin = computed(() => {
    const o = selected.value?.origin;
    if (!o?.file) return null;
    return o.line ? `${o.file}:${o.line}` : o.file;
});
const metadata = computed(() => {
    const m = selected.value?.metadata;
    return m && Object.keys(m).length ? JSON.stringify(m, null, 2) : null;
});

const toggle = (set: typeof hidden, key: string) => {
    const next = new Set(set.value);
    if (!next.delete(key)) next.add(key);
    set.value = next;
};
const onScroll = (e: Event) => {
    const el = e.target as HTMLElement;
    scrollTop.value = el.scrollTop;
    viewHeight.value = el.clientHeight || viewHeight.value;
};
</script>

<template>
    <div class="h-full flex flex-col min-h-0 text-ld-md">
        <template v-if="profile">
            <div class="shrink-0 px-3 sm:px-4 pt-3 space-y-2">
                <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted">
                    <span class="font-mono font-medium text-(--lens-strong) truncate">{{ profile.label }}</span>
                    <span
                        >total
                        <span class="font-mono font-semibold text-(--lens-strong) tabular-nums">{{
                            formatDuration(profile.total_duration_ms)
                        }}</span></span
                    >
                    <span v-if="profile.wall_duration_ms !== undefined"
                        >wall
                        <span class="font-mono tabular-nums">{{ formatDuration(profile.wall_duration_ms) }}</span></span
                    >
                    <span
                        v-if="profile.overhead_ms"
                        title="Lens and profiler time left out of the total"
                        >excluded
                        <span class="font-mono tabular-nums">{{ formatDuration(profile.overhead_ms) }}</span></span
                    >
                    <span class="ml-auto font-mono tabular-nums">{{ profile.entries.length }} entries</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                    <button
                        v-for="t in types"
                        :key="t.type"
                        type="button"
                        data-lens-part="profiler-type"
                        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs hover:bg-(--lens-raised)"
                        :class="hidden.has(t.type) ? 'text-faint line-through' : 'text-muted'"
                        :aria-pressed="!hidden.has(t.type)"
                        :title="`${formatDuration(t.ms)} self time`"
                        @click="toggle(hidden, t.type)"
                    >
                        <span
                            class="size-2 rounded-full"
                            :class="legendDotColor(t.type)"
                        />
                        {{ t.label }}
                        <span class="font-mono tabular-nums text-faint">{{ t.count }}</span>
                    </button>
                    <input
                        v-model="query"
                        type="search"
                        placeholder="Filter"
                        class="ml-auto w-36 px-2 py-0.5 rounded-md bg-(--lens-inset) text-xs outline-none"
                    />
                </div>
            </div>

            <div
                class="flex-1 min-h-0 overflow-auto mt-2 mx-3 sm:mx-4 rounded-md bg-(--lens-inset)"
                data-lens-part="profiler-rows"
                @scroll.passive="onScroll"
            >
                <div
                    class="relative"
                    :style="{ height: `${rows.length * ROW}px` }"
                >
                    <div
                        v-for="(row, i) in visible"
                        :key="row.entry.id"
                        class="absolute inset-x-0 flex items-center gap-2 pr-3 text-xs cursor-pointer hover:bg-(--lens-raised)"
                        :class="row.entry.id === selectedId ? 'bg-(--lens-raised)' : ''"
                        :style="{ top: `${(first + i) * ROW}px`, height: `${ROW}px` }"
                        @click="selectedId = row.entry.id === selectedId ? null : row.entry.id"
                    >
                        <div
                            class="w-56 shrink-0 flex items-center gap-1 min-w-0"
                            :style="{ paddingLeft: `${8 + row.depth * 12}px` }"
                        >
                            <button
                                v-if="row.children && !query"
                                type="button"
                                class="w-3 shrink-0 text-faint"
                                :aria-expanded="!collapsed.has(row.entry.id)"
                                @click.stop="toggle(collapsed, row.entry.id)"
                            >
                                {{ collapsed.has(row.entry.id) ? '›' : '⌄' }}
                            </button>
                            <span
                                v-else
                                class="w-3 shrink-0"
                            />
                            <span
                                class="font-mono truncate"
                                :class="row.slow ? 'text-(--lens-warn)' : 'text-(--lens-strong)'"
                                :title="`${typeLabels[row.entry.type] ?? row.entry.type}: ${row.label}`"
                                >{{ row.label }}</span
                            >
                        </div>
                        <div class="relative flex-1 h-3">
                            <div
                                class="absolute inset-y-0 rounded-sm"
                                :class="row.color"
                                :style="{ left: `${row.left}%`, width: `${row.width}%` }"
                            />
                        </div>
                        <span class="w-16 shrink-0 text-right font-mono tabular-nums text-muted">{{
                            formatDuration(row.entry.duration_ms)
                        }}</span>
                    </div>
                </div>
            </div>

            <div
                v-if="selected"
                class="shrink-0 max-h-48 overflow-auto mx-3 sm:mx-4 my-2 px-3 py-2 rounded-md bg-(--lens-inset) text-xs space-y-1"
                data-lens-part="profiler-detail"
            >
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span
                        class="size-2 rounded-full"
                        :class="legendDotColor(selected.type)"
                    />
                    <span class="text-muted">{{ typeLabels[selected.type] ?? selected.type }}</span>
                    <span class="font-mono font-medium text-(--lens-strong) break-all">{{ selected.name }}</span>
                </div>
                <div class="flex flex-wrap gap-x-4 text-muted font-mono tabular-nums">
                    <span>start {{ formatDuration(selected.start_ms) }}</span>
                    <span>duration {{ formatDuration(selected.duration_ms) }}</span>
                    <span v-if="selected.self_duration_ms != null"
                        >self {{ formatDuration(selected.self_duration_ms) }}</span
                    >
                </div>
                <div
                    v-if="origin"
                    class="font-mono text-faint break-all"
                >
                    {{ origin }}
                </div>
                <pre
                    v-if="metadata"
                    class="font-mono text-ld-xs text-muted whitespace-pre-wrap break-all"
                    >{{ metadata }}</pre>
            </div>
            <div
                v-else
                class="h-2 shrink-0"
            />
        </template>

        <div
            v-else
            class="p-3 sm:p-4"
        >
            <p class="px-3 py-4 rounded-md bg-(--lens-inset) text-xs text-muted">
                <template v-if="enabled">No profile for this request.</template>
                <template v-else>
                    The profiler is off. Turn on
                    <button
                        type="button"
                        class="underline text-(--lens-strong)"
                        @click="emit('settings')"
                    >
                        Profiler in Settings</button
                    >, or set <code class="font-mono">lens.observers.profiler: true</code> in laradumps.yaml.
                </template>
            </p>
        </div>
    </div>
</template>
