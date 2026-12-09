<script lang="ts">
export type { LivewireRow } from '../components/LivewireGroups.vue';
</script>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import ComponentTree from '../components/ComponentTree.vue';
import LivewireGroups, { actionClass, type LivewireGroup, type LivewireRow } from '../components/LivewireGroups.vue';
import { livewireTree, type TreeNode } from '../component-tree';

const props = defineProps<{ rows: LivewireRow[]; all: LivewireRow[] }>();

const grouped = (rows: LivewireRow[]): LivewireGroup[] => {
    const byId = new Map<string, LivewireRow[]>();
    for (const row of rows) byId.set(row.component.id, [...(byId.get(row.component.id) ?? []), row]);
    return [...byId].map(([id, entries]) => ({
        id,
        row: entries[entries.length - 1],
        earlier: entries.slice(0, -1).reverse()
    }));
};
const groups = computed(() => grouped(props.rows));
const pageGroups = computed(() => grouped(props.all));
const groupOf = computed(() => new Map(pageGroups.value.map((group) => [group.id, group])));

const tree = shallowRef<TreeNode[] | null | undefined>(undefined);
const read = () => {
    const live = window.Livewire?.all?.() ?? [];
    const named = new Map(props.all.map((row) => [row.component.id, row.component.name]));
    const nodes = livewireTree(document, (id) => live.find((c) => c.id === id)?.name ?? named.get(id) ?? '');
    tree.value = nodes.length ? nodes : null;
};
read();
watch(
    () => props.all.length,
    () => setTimeout(read, 50)
);
const batchOf = (row: LivewireRow) => row.key.slice(0, row.key.lastIndexOf(':'));
const latest = computed(() => {
    const last = props.all[props.all.length - 1];
    return new Set(
        last ? props.all.filter((row) => batchOf(row) === batchOf(last)).map((row) => row.component.id) : []
    );
});
const total = computed(() => {
    const count = (nodes: TreeNode[]): number => nodes.reduce((sum, node) => sum + 1 + count(node.children), 0);
    return count(tree.value ?? []);
});

const filter = ref('');
const shownGroups = computed(() => {
    const term = filter.value.trim().toLowerCase();
    return term ? groups.value.filter(({ row }) => row.component.name.toLowerCase().includes(term)) : groups.value;
});
</script>

<template>
    <div class="h-full flex flex-col text-ld-md">
        <div
            class="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-10 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <span class="font-medium text-(--lens-strong)">
                <template v-if="tree">{{ total }} {{ total === 1 ? 'component' : 'components' }} · </template
                >{{ tree ? pageGroups.length : groups.length }} active
            </span>
            <label
                class="flex items-center gap-1.5 w-full sm:w-48 h-7 px-2.5 rounded-md border border-(--lens-line-strong) bg-base-100"
            >
                <svg
                    class="w-3 h-3 shrink-0 text-muted"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                >
                    <circle
                        cx="11"
                        cy="11"
                        r="7"
                    />
                    <path d="M20 20l-4-4" />
                </svg>
                <input
                    v-model="filter"
                    placeholder="Filter components…"
                    aria-label="Filter components"
                    class="w-full border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-faint"
                />
            </label>
        </div>
        <ComponentTree
            v-if="tree"
            :nodes="tree"
            :filter="filter"
            missing="No Livewire components on this page."
        >
            <template #badge="{ node }">
                <span
                    v-if="latest.has(node.id)"
                    class="shrink-0 ml-1 w-1.5 h-1.5 rounded-full bg-(--lens-accent)"
                    title="Updated in the latest request"
                />
                <span
                    v-if="groupOf.has(node.id)"
                    class="shrink-0 ml-1 px-1 py-px rounded-md font-sans text-ld-2xs font-medium"
                    :class="actionClass(groupOf.get(node.id)!.row.component)"
                    >{{ groupOf.get(node.id)!.row.component.action
                    }}<template v-if="groupOf.get(node.id)!.earlier.length">
                        ×{{ groupOf.get(node.id)!.earlier.length + 1 }}</template
                    ></span
                >
            </template>
            <template #detail="{ node }">
                <LivewireGroups
                    v-if="groupOf.has(node.id)"
                    class="-mx-3 font-sans"
                    :groups="[groupOf.get(node.id)!]"
                    plain
                    open
                />
            </template>
        </ComponentTree>
        <div
            v-else-if="tree === null"
            class="flex-1 min-h-0 overflow-auto"
        >
            <LivewireGroups :groups="shownGroups" />
            <p
                v-if="filter && !shownGroups.length"
                class="px-3.5 py-4 text-xs text-muted"
            >
                No component matches “{{ filter }}”.
            </p>
        </div>
    </div>
</template>
