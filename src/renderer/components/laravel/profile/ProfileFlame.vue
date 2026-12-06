<script setup lang="ts">
import { computed, ref, watch, toRef } from 'vue';
import type { Profile, ProfileEntry } from '@/store/profile';
import { ChevronRightIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { entryBarColor, entryLabel, formatDuration, legendDotColor, typeLabels } from './profileHelpers';

const props = defineProps<{
    profile: Profile;
    hiddenTypes: Set<string>;
    searchQuery?: string;
    selectedId?: string | null;
}>();

const emit = defineEmits<{
    (e: 'select', entry: ProfileEntry): void;
}>();

const flameRootId = defineModel<string | null>('zoomId', { default: null });
watch(toRef(props, 'profile'), () => {
    flameRootId.value = null;
});

const childrenMap = computed((): Map<string | null, ProfileEntry[]> => {
    const map = new Map<string | null, ProfileEntry[]>();
    for (const e of props.profile.entries) {
        const arr = map.get(e.parent_id) ?? [];
        arr.push(e);
        map.set(e.parent_id, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.start_ms - b.start_ms);
    return map;
});

const entriesById = computed((): Map<string, ProfileEntry> => {
    const map = new Map<string, ProfileEntry>();
    for (const e of props.profile.entries) map.set(e.id, e);
    return map;
});

const selfMs = (entry: ProfileEntry): number => {
    const children = childrenMap.value.get(entry.id) ?? [];
    const childSum = children.reduce((s, c) => s + (c.duration_ms ?? 0), 0);
    return Math.max(0, (entry.duration_ms ?? 0) - childSum);
};

type FlameNode = {
    entry: ProfileEntry;
    depth: number;
    left: number;
    width: number;
    self: number;
    matched: boolean;
};

const FLAME_MIN_WIDTH = 0.2;

const flameRootEntry = computed((): ProfileEntry | null =>
    flameRootId.value ? (entriesById.value.get(flameRootId.value) ?? null) : null
);

const matchesSearch = (entry: ProfileEntry, q: string): boolean => {
    if (!q) return true;
    return (
        entryLabel(entry).toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        (entry.origin?.class ?? '').toLowerCase().includes(q)
    );
};

const flameNodes = computed((): FlameNode[] => {
    const typeAllowed = (e: ProfileEntry) => !props.hiddenTypes.has(e.type);
    const q = (props.searchQuery ?? '').trim().toLowerCase();

    const root = flameRootEntry.value;
    const focusStart = root ? root.start_ms : 0;
    const focusDuration = (root ? root.duration_ms : props.profile.total_duration_ms) || 1;

    const nodes: FlameNode[] = [];

    const pushNode = (entry: ProfileEntry, depth: number) => {
        const rawWidth = ((entry.duration_ms ?? 0) / focusDuration) * 100;
        if (rawWidth < FLAME_MIN_WIDTH) return;
        const left = Math.max(0, Math.min(((entry.start_ms - focusStart) / focusDuration) * 100, 100));
        nodes.push({
            entry,
            depth,
            left,
            width: Math.min(rawWidth, 100 - left),
            self: selfMs(entry),
            matched: matchesSearch(entry, q)
        });
        for (const child of childrenMap.value.get(entry.id) ?? []) {
            if (!typeAllowed(child) || child.duration_ms === null) continue;
            pushNode(child, depth + 1);
        }
    };

    if (root) {
        pushNode(root, 0);
    } else {
        for (const e of childrenMap.value.get(null) ?? []) {
            if (!typeAllowed(e) || e.duration_ms === null) continue;
            pushNode(e, 0);
        }
    }
    return nodes;
});

const flameRows = computed((): FlameNode[][] => {
    const rows: FlameNode[][] = [];
    for (const n of flameNodes.value) (rows[n.depth] ??= []).push(n);
    return rows;
});

const flameBreadcrumb = computed((): ProfileEntry[] => {
    const root = flameRootEntry.value;
    if (!root) return [];
    const trail: ProfileEntry[] = [];
    let cur: ProfileEntry | undefined = root;
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
        guard.add(cur.id);
        trail.unshift(cur);
        cur = cur.parent_id ? entriesById.value.get(cur.parent_id) : undefined;
    }
    return trail;
});

const flameFocusDuration = computed(() => flameRootEntry.value?.duration_ms ?? props.profile.total_duration_ms ?? 0);

const flameMarkers = computed((): number[] => {
    const max = flameFocusDuration.value || 100;
    const step = Math.ceil(max / 8) || 10;
    const out: number[] = [];
    for (let i = 0; i <= max; i += step) out.push(Math.round(i));
    return out;
});

const hovered = ref<{ node: FlameNode; x: number; y: number } | null>(null);
const onHover = (e: MouseEvent, node: FlameNode) => {
    hovered.value = { node, x: e.clientX, y: e.clientY };
};

const zoomFlame = (id: string) => {
    flameRootId.value = id;
};
const resetFlameZoom = () => {
    flameRootId.value = null;
};

const onNodeClick = (entry: ProfileEntry) => {
    if (props.selectedId === entry.id) {
        zoomFlame(entry.id);
    } else {
        emit('select', entry);
    }
};

const isNeutralBar = (entry: ProfileEntry) =>
    entry.type === 'app' && (entry.name === 'app(start)' || entry.name === 'app(end)');
</script>

<template>
    <div class="flex-1 flex flex-col overflow-hidden min-h-0 min-w-0">
        <!-- Breadcrumb / zoom controls -->
        <div
            v-if="flameBreadcrumb.length > 0"
            class="shrink-0 flex items-center gap-1 px-3 h-7 border-b border-base-content/10 bg-base-200/35 text-ld-xs overflow-x-auto select-none"
        >
            <button
                type="button"
                class="text-base-content/55 hover:text-base-content cursor-pointer shrink-0 font-medium"
                @click="resetFlameZoom"
            >
                {{ $t('profiler.root') }}
            </button>
            <template
                v-for="(node, bi) in flameBreadcrumb"
                :key="node.id"
            >
                <ChevronRightIcon class="size-3 text-base-content/30 shrink-0" />
                <button
                    type="button"
                    class="shrink-0 font-mono truncate max-w-44 cursor-pointer"
                    :class="
                        bi === flameBreadcrumb.length - 1
                            ? 'text-base-content font-semibold'
                            : 'text-base-content/55 hover:text-base-content'
                    "
                    @click="zoomFlame(node.id)"
                >
                    {{ entryLabel(node) }}
                </button>
            </template>
            <button
                type="button"
                class="inline-flex items-center gap-1 h-5 px-2 rounded text-ld-2xs font-medium text-base-content/65 hover:text-base-content hover:bg-base-content/10 ml-auto shrink-0 cursor-pointer transition-colors"
                @click="resetFlameZoom"
            >
                <XMarkIcon class="size-3" />
                {{ $t('profiler.reset_zoom') }}
            </button>
        </div>

        <!-- Time ruler -->
        <div
            v-if="flameNodes.length > 0"
            class="shrink-0 relative h-7 border-b border-base-content/10 px-3 bg-base-200/25 select-none"
        >
            <div class="relative h-full">
                <div
                    v-for="m in flameMarkers"
                    :key="m"
                    class="absolute font-mono text-[0.59375rem] text-base-content/40 -translate-x-1/2 top-1/2 -translate-y-1/2 tabular-nums"
                    :style="{ left: `${(m / (flameFocusDuration || 1)) * 100}%` }"
                >
                    {{ m }}ms
                </div>
            </div>
        </div>

        <!-- Stacked rows -->
        <div class="flex-1 overflow-auto min-h-0 px-3 py-2.5">
            <div
                v-if="flameNodes.length > 0"
                class="flex flex-col gap-0.5"
            >
                <div
                    v-for="(row, depth) in flameRows"
                    :key="depth"
                    class="relative h-5.5 w-full"
                >
                    <div
                        v-for="n in row"
                        :key="n.entry.id"
                        class="absolute h-full rounded-ld-xs flex items-center px-1.5 overflow-hidden cursor-pointer font-mono text-ld-2xs leading-none transition-all select-none"
                        :class="[
                            entryBarColor(n.entry),
                            isNeutralBar(n.entry)
                                ? 'text-base-content/80'
                                : 'text-white font-medium [text-shadow:0_1px_1px_rgba(0,0,0,0.38)]',
                            selectedId === n.entry.id ? 'ring-2 ring-base-content z-10' : '',
                            searchQuery && !n.matched ? 'opacity-25' : ''
                        ]"
                        :style="{ left: `${n.left}%`, width: `${n.width}%` }"
                        @click="onNodeClick(n.entry)"
                        @dblclick.stop="zoomFlame(n.entry.id)"
                        @mousemove="onHover($event, n)"
                        @mouseleave="hovered = null"
                    >
                        <span class="truncate">{{ entryLabel(n.entry) }}</span>
                    </div>
                </div>
            </div>
            <div
                v-else
                class="h-full flex items-center justify-center text-xs text-base-content/45"
            >
                {{ $t('profiler.no_call_stack_to_display') }}
            </div>
        </div>

        <!-- Instant hover tooltip -->
        <Teleport to="body">
            <div
                v-if="hovered"
                class="fixed z-[60] pointer-events-none rounded-lg border border-base-content/15 bg-base-300 shadow-2xl px-2.5 py-2 text-ld-xs leading-relaxed max-w-xs"
                :style="{ left: `${hovered.x + 14}px`, top: `${hovered.y + 14}px` }"
            >
                <div class="flex items-center gap-1.5 font-semibold text-base-content">
                    <span
                        class="size-2 rounded-full shrink-0"
                        :class="legendDotColor(hovered.node.entry.type)"
                    ></span>
                    <span class="truncate font-mono">{{ entryLabel(hovered.node.entry) }}</span>
                </div>
                <div class="mt-1 grid grid-cols-[auto_1fr] gap-x-2.5 text-base-content/80 font-mono text-ld-2xs">
                    <span class="text-base-content/45">{{ $t('profiler.type') }}</span>
                    <span>{{ typeLabels[hovered.node.entry.type] || hovered.node.entry.type }}</span>
                    <span class="text-base-content/45">{{ $t('total') }}</span>
                    <span
                        >{{ formatDuration(hovered.node.entry.duration_ms) }} ({{
                            hovered.node.width.toFixed(1)
                        }}%)</span
                    >
                    <span class="text-base-content/45">{{ $t('profiler.self') }}</span>
                    <span>{{ formatDuration(hovered.node.self) }}</span>
                </div>
                <div class="mt-1 text-ld-2xs text-base-content/45">Click to inspect · Double-click to zoom</div>
            </div>
        </Teleport>
    </div>
</template>
