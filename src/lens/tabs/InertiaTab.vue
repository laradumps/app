<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import ComponentTree from '../components/ComponentTree.vue';
import InertiaVisits, { label } from '../components/InertiaVisits.vue';
import { readTree, type TreeNode } from '../component-tree';
import type { InertiaEntry } from '../inertia-collector';

const props = defineProps<{ visits: InertiaEntry[]; all: InertiaEntry[] }>();

const ordered = computed(() => [...props.visits].reverse());
const pageOrdered = computed(() => [...props.all].reverse());
const failed = computed(() => props.all.filter((v) => v.status !== 'ok' && v.status !== 'cancelled').length);

const tree = shallowRef<TreeNode[] | null | undefined>(undefined);
const read = () => {
    const page = pageOrdered.value.find((v) => v.component);
    try {
        tree.value = readTree(page && { component: page.component, keys: Object.keys(page.sizes) });
    } catch {
        tree.value = null;
    }
};
read();
watch(
    () => props.all.length,
    () => setTimeout(read, 50)
);

const filter = ref('');
const shown = computed(() => {
    const term = filter.value.trim().toLowerCase();
    if (!term) return ordered.value;
    return ordered.value.filter((v) =>
        [v.component, v.url, v.method, label(v), ...Object.keys(v.sizes)].some((text) =>
            text.toLowerCase().includes(term)
        )
    );
});
</script>

<template>
    <div class="h-full flex flex-col text-ld-md">
        <div
            class="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-10 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <span class="font-medium text-(--lens-strong)">
                <template v-if="tree">{{ all.length }} {{ all.length === 1 ? 'visit' : 'visits' }}</template>
                <template v-else>
                    <template v-if="filter">{{ shown.length }} of </template>{{ visits.length }}
                    {{ visits.length === 1 ? 'visit' : 'visits' }}
                </template>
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
                    :placeholder="tree ? 'Filter components…' : 'Filter visits…'"
                    :aria-label="tree ? 'Filter components' : 'Filter visits'"
                    class="w-full border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-faint"
                />
            </label>
        </div>
        <ComponentTree
            v-if="tree"
            :nodes="tree"
            :filter="filter"
            missing="No Vue or React app found on this page."
        >
            <template #badge="{ node }">
                <span
                    v-if="node.page"
                    class="shrink-0 ml-1 px-1 py-px rounded-md font-sans text-ld-2xs font-medium"
                    :class="
                        failed
                            ? 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)'
                            : 'bg-(--lens-get-soft) text-(--lens-get) ring-1 ring-inset ring-(--lens-get-ring)'
                    "
                    >page · {{ all.length }} {{ all.length === 1 ? 'visit' : 'visits' }}</span
                >
            </template>
            <template #detail="{ node }">
                <section v-if="node.page">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Visits</h4>
                    <InertiaVisits
                        class="-mx-3 font-sans"
                        :visits="pageOrdered"
                        plain
                    />
                </section>
            </template>
        </ComponentTree>
        <div
            v-else-if="tree === null"
            class="flex-1 min-h-0 overflow-auto"
        >
            <InertiaVisits :visits="shown" />
            <p
                v-if="filter && !shown.length"
                class="px-3.5 py-4 text-xs text-muted"
            >
                No visit matches “{{ filter }}”.
            </p>
        </div>
    </div>
</template>
