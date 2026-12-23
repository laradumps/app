<script setup lang="ts">
import { computed, inject, onUnmounted, ref, watch, type Ref } from 'vue';
import VueJsonPretty from 'vue-json-pretty';
import type { TreeNode } from '../component-tree';
import { outline } from '../outline';

const props = defineProps<{
    nodes: TreeNode[] | null;
    filter: string;
    missing: string;
}>();

const closed = ref(new Set<string>());
const rows = computed(() => {
    const term = props.filter.trim().toLowerCase();
    const out: { node: TreeNode; depth: number }[] = [];
    const add = (nodes: TreeNode[], depth: number) => {
        for (const node of nodes) {
            if (!term || node.name.toLowerCase().includes(term)) out.push({ node, depth: term ? 0 : depth });
            if (term || !closed.value.has(node.id)) add(node.children, depth + 1);
        }
    };
    add(props.nodes ?? [], 0);
    return out;
});
const toggle = (id: string) => {
    const next = new Set(closed.value);
    if (!next.delete(id)) next.add(id);
    closed.value = next;
};

const selectedId = ref<string | null>(null);
const find = (nodes: TreeNode[], id: string): TreeNode | null => {
    for (const node of nodes) {
        if (node.id === id) return node;
        const inner = find(node.children, id);
        if (inner) return inner;
    }
    return null;
};
const selected = computed(() => (selectedId.value ? find(props.nodes ?? [], selectedId.value) : null));
const detail = computed(() => {
    try {
        return selected.value ? Object.entries(selected.value.detail()) : [];
    } catch {
        return [];
    }
});
const size = computed(() => {
    const r = selected.value?.rect();
    return r ? `${Math.round(r.width)} × ${Math.round(r.height)}` : 'not rendered';
});

const panelVisible = inject<Ref<boolean>>('lensPanelVisible', ref(true));
const hover = (node: TreeNode | null) => outline(panelVisible.value ? node?.rect() : null, node?.name);
const select = (node: TreeNode | null) => {
    selectedId.value = node && node.id !== selectedId.value ? node.id : null;
    hover(node && selectedId.value ? node : null);
};
watch(panelVisible, () => hover(selected.value));
onUnmounted(() => outline(null));
</script>

<template>
    <div
        class="relative flex-1 min-h-0 flex"
        @keydown.esc="select(null)"
    >
        <div
            class="flex-1 min-w-0 overflow-auto py-1 font-mono text-xs"
            @mouseleave="hover(selected)"
        >
            <div
                v-for="{ node, depth } in rows"
                :key="node.id"
                class="flex items-center gap-1 h-6 pr-3 cursor-pointer"
                :class="node.id === selectedId ? 'bg-(--lens-selected)' : 'hover:bg-(--lens-inset)'"
                :style="{ paddingLeft: `${12 + depth * 14}px` }"
                data-lens-part="component-tree"
                @mouseenter="hover(node)"
                @click="select(node)"
            >
                <button
                    v-if="node.children.length && !filter"
                    type="button"
                    class="w-3 shrink-0 text-faint cursor-pointer"
                    :aria-label="closed.has(node.id) ? 'Expand' : 'Collapse'"
                    @click.stop="toggle(node.id)"
                >
                    {{ closed.has(node.id) ? '▸' : '▾' }}
                </button>
                <span
                    v-else
                    class="w-3 shrink-0"
                />
                <span class="truncate text-(--lens-strong)">&lt;{{ node.name }}&gt;</span>
                <slot
                    name="badge"
                    :node="node"
                />
            </div>
            <p
                v-if="!rows.length"
                class="px-3.5 py-4 font-sans text-muted"
            >
                <template v-if="nodes === null">{{ missing }}</template>
                <template v-else-if="filter">No component matches “{{ filter }}”.</template>
                <template v-else>No components rendered.</template>
            </p>
        </div>
        <aside
            v-if="selected"
            class="@container absolute inset-y-0 right-0 w-full @xl:static @xl:w-[45%] @xl:max-w-md shrink-0 flex flex-col border-l border-line bg-(--lens-popover) @xl:bg-base-100 shadow-xl @xl:shadow-none"
            data-lens-part="component-detail"
        >
            <header class="shrink-0 flex items-center gap-2 h-9 px-3 border-b border-line">
                <span class="min-w-0 truncate font-mono text-xs font-medium text-(--lens-strong)"
                    >&lt;{{ selected.name }}&gt;</span
                >
                <span class="shrink-0 font-mono text-xs text-faint tabular-nums">{{ size }}</span>
                <button
                    type="button"
                    class="ml-auto shrink-0 w-6 h-6 rounded-md text-muted hover:text-(--lens-strong) hover:bg-(--lens-inset) cursor-pointer"
                    aria-label="Close details"
                    @click="select(null)"
                >
                    ×
                </button>
            </header>
            <div class="flex-1 min-h-0 overflow-auto px-3 py-2.5 flex flex-col gap-3 font-mono text-xs leading-[1.7]">
                <slot
                    name="detail"
                    :node="selected"
                />
                <section
                    v-for="[title, value] in detail"
                    :key="title"
                >
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">{{ title }}</h4>
                    <VueJsonPretty
                        :data="value as any"
                        :deep="1"
                        :show-length="true"
                        :show-line="false"
                    />
                </section>
                <p
                    v-if="!detail.length && !$slots.detail"
                    class="font-sans text-muted"
                >
                    No props or state.
                </p>
            </div>
        </aside>
    </div>
</template>
