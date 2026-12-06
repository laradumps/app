<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Profile, ProfileEntry } from '@/store/profile';
import { entryLabel, formatDuration, legendDotColor, slowThresholdMs, typeColors } from './profileHelpers';

const props = defineProps<{
    profile: Profile;
    hiddenTypes: Set<string>;
    searchQuery?: string;
    selectedId?: string | null;
}>();

const emit = defineEmits<{
    (e: 'select', entry: ProfileEntry): void;
}>();

const NAME_COLUMN_MIN = 140;
const NAME_COLUMN_MAX = 680;
const NAME_COLUMN_OFFSET = 54;
const nameWidth = ref(240);
const sortBy = ref<'total' | 'self' | 'calls'>('total');

let resizeStartX = 0;
let resizeStartWidth = 0;

const onResizeMove = (event: MouseEvent): void => {
    const next = resizeStartWidth + (event.clientX - resizeStartX);
    nameWidth.value = Math.min(NAME_COLUMN_MAX, Math.max(NAME_COLUMN_MIN, next));
};

const onResizeEnd = (): void => {
    window.removeEventListener('mousemove', onResizeMove);
    window.removeEventListener('mouseup', onResizeEnd);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
};

const startResize = (event: MouseEvent): void => {
    resizeStartX = event.clientX;
    resizeStartWidth = nameWidth.value;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onResizeMove);
    window.addEventListener('mouseup', onResizeEnd);
};

const slowMs = computed(() => slowThresholdMs(props.profile.total_duration_ms));

const childSumMap = computed(() => {
    const sums = new Map<string, number>();
    for (const entry of props.profile.entries) {
        if (!entry.parent_id) continue;
        sums.set(entry.parent_id, (sums.get(entry.parent_id) ?? 0) + (entry.duration_ms ?? 0));
    }
    return sums;
});

type Hotspot = {
    key: string;
    label: string;
    type: string;
    totalMs: number;
    selfMs: number;
    count: number;
    rep: ProfileEntry;
};

const hotspots = computed((): Hotspot[] => {
    const map = new Map<string, Hotspot>();
    const q = (props.searchQuery ?? '').trim().toLowerCase();

    for (const e of props.profile.entries) {
        if (props.hiddenTypes.has(e.type)) continue;
        const label = entryLabel(e);
        if (
            q &&
            !label.toLowerCase().includes(q) &&
            !e.name.toLowerCase().includes(q) &&
            !(e.origin?.class ?? '').toLowerCase().includes(q)
        ) {
            continue;
        }
        const dur = e.duration_ms ?? 0;
        const self = Math.max(0, dur - (childSumMap.value.get(e.id) ?? 0));
        const key = `${e.type}|${label}`;
        const cur = map.get(key);
        if (cur) {
            cur.totalMs += dur;
            cur.selfMs += self;
            cur.count += 1;
            if (dur > (cur.rep.duration_ms ?? 0)) cur.rep = e;
        } else {
            map.set(key, { key, label, type: e.type, totalMs: dur, selfMs: self, count: 1, rep: e });
        }
    }

    const list = [...map.values()];
    if (sortBy.value === 'self') return list.sort((a, b) => b.selfMs - a.selfMs);
    if (sortBy.value === 'calls') return list.sort((a, b) => b.count - a.count || b.totalMs - a.totalMs);
    return list.sort((a, b) => b.totalMs - a.totalMs);
});

const maxMetricMs = computed(() => {
    if (!hotspots.value.length) return 1;
    return Math.max(
        ...hotspots.value.map((h) => (sortBy.value === 'self' ? h.selfMs : h.totalMs)),
        1
    );
});

const sharePercent = (ms: number) => {
    const total = props.profile.total_duration_ms || 1;
    return Math.min(100, (ms / total) * 100).toFixed(1);
};
</script>

<template>
    <div class="flex-1 flex flex-col relative min-h-0 min-w-0">
        <!-- Draggable column splitter -->
        <div
            class="absolute top-0 bottom-0 z-20 w-2 -translate-x-1/2 cursor-col-resize group/resize"
            :style="{ left: `${NAME_COLUMN_OFFSET + nameWidth}px` }"
            :title="$t('profiler.drag_to_resize')"
            @mousedown.prevent="startResize"
        >
            <div
                class="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-base-content/10 transition-colors group-hover/resize:w-0.5 group-hover/resize:bg-primary"
            ></div>
        </div>

        <!-- Column Header -->
        <div
            class="shrink-0 flex items-center gap-2.5 h-7 px-3 border-b border-base-content/10 bg-base-200/35 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45 select-none"
        >
            <span class="w-5 text-right shrink-0">#</span>
            <span class="w-2.5 shrink-0"></span>
            <span
                class="truncate shrink-0"
                :style="{ width: nameWidth + 'px' }"
                >Span / Function</span
            >
            <span class="flex-1 pl-1">Impact</span>
            <button
                type="button"
                class="w-12 text-right shrink-0 cursor-pointer transition-colors hover:text-base-content"
                :class="sortBy === 'calls' ? 'text-primary' : ''"
                @click="sortBy = 'calls'"
            >
                Calls
            </button>
            <button
                type="button"
                class="w-18 text-right shrink-0 cursor-pointer transition-colors hover:text-base-content"
                :class="sortBy === 'self' ? 'text-primary' : ''"
                @click="sortBy = 'self'"
            >
                {{ $t('profiler.self') }}
            </button>
            <button
                type="button"
                class="w-24 text-right shrink-0 cursor-pointer transition-colors hover:text-base-content"
                :class="sortBy === 'total' ? 'text-primary' : ''"
                @click="sortBy = 'total'"
            >
                {{ $t('total') }}
            </button>
        </div>

        <!-- Rows -->
        <div
            v-if="hotspots.length > 0"
            class="flex-1 overflow-y-auto px-2 py-1 space-y-px"
        >
            <div
                v-for="(h, idx) in hotspots"
                :key="h.key"
                class="flex items-center gap-2.5 px-1.5 py-1.5 rounded-md cursor-pointer transition-colors select-none"
                :class="
                    selectedId === h.rep.id
                        ? 'bg-primary/12 ring-1 ring-inset ring-primary/30'
                        : 'hover:bg-base-content/[0.045]'
                "
                @click="emit('select', h.rep)"
            >
                <span class="w-5 text-ld-2xs text-base-content/40 font-mono text-right tabular-nums shrink-0">
                    {{ idx + 1 }}
                </span>
                <span
                    class="size-2.5 rounded-full shrink-0"
                    :class="legendDotColor(h.type)"
                ></span>
                <span
                    class="text-xs font-mono truncate shrink-0"
                    :class="selectedId === h.rep.id ? 'text-base-content font-medium' : 'text-base-content/85'"
                    :style="{ width: nameWidth + 'px' }"
                    :title="h.label"
                    >{{ h.label }}</span
                >
                <div class="flex-1 relative h-2 bg-base-content/[0.06] rounded-full overflow-hidden min-w-12">
                    <div
                        class="absolute inset-y-0 left-0 rounded-full transition-all"
                        :class="typeColors[h.type] || 'bg-primary'"
                        :style="{
                            width: `${Math.max(((sortBy === 'self' ? h.selfMs : h.totalMs) / maxMetricMs) * 100, 1.5)}%`
                        }"
                    ></div>
                </div>
                <span class="w-12 text-right font-mono text-ld-xs tabular-nums text-base-content/50 shrink-0">
                    <template v-if="h.count > 1">{{ h.count }}×</template>
                    <template v-else>1</template>
                </span>
                <span class="w-18 text-right font-mono text-ld-xs tabular-nums text-base-content/65 shrink-0">
                    {{ formatDuration(h.selfMs) }}
                </span>
                <span
                    class="w-24 text-right font-mono text-ld-xs tabular-nums shrink-0"
                    :class="
                        h.totalMs >= slowMs
                            ? 'text-warning font-semibold'
                            : 'text-base-content/85 font-medium'
                    "
                >
                    {{ formatDuration(h.totalMs) }}
                    <span class="text-ld-2xs font-normal text-base-content/40">{{ sharePercent(h.totalMs) }}%</span>
                </span>
            </div>
        </div>

        <div
            v-else
            class="flex-1 flex items-center justify-center text-xs text-base-content/45"
        >
            No spans match the current filter.
        </div>
    </div>
</template>
