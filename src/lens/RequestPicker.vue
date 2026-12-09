<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { RequestRecord } from './request-tree';
import RequestList, { methodColor, methodOf, pathOf, type RequestScope } from './RequestList.vue';

const props = defineProps<{
    requests: RequestRecord[];
    selectedId: string | null;
    counts: Record<string, Partial<Record<string, number>>>;
    nPlusOne: Set<string>;
    maxHeight: string;
    docked: boolean;
    panelOpen: boolean;
    upward: boolean;
    unread?: Set<string>;
    newCount?: number;
    scope?: RequestScope;
    scopeCounts?: Record<RequestScope, number>;
}>();

const emit = defineEmits<{
    (e: 'select', id: string): void;
    (e: 'toggle-panel'): void;
    (e: 'menu', id: string, x: number, y: number): void;
    (e: 'read-all'): void;
    (e: 'latest'): void;
    (e: 'scope', scope: RequestScope): void;
}>();

const open = ref(false);
const alignLeft = ref(false);
const wrapper = ref<HTMLElement | null>(null);
const button = ref<HTMLButtonElement | null>(null);

const current = computed(() => {
    const i = props.requests.findIndex((r) => r.id === props.selectedId);
    return i < 0 ? null : { r: props.requests[i], n: i + 1 };
});

const close = (focusButton = false) => {
    open.value = false;
    if (focusButton) button.value?.focus();
};

const toggle = () => {
    if (props.docked) return emit('toggle-panel');
    if (open.value) return close();
    alignLeft.value = (button.value?.getBoundingClientRect().right ?? 0) < 532;
    open.value = true;
};

const openPicker = () => {
    if (!props.docked && !open.value) toggle();
};
defineExpose({ openPicker });

const pick = (id: string) => {
    emit('select', id);
    close(true);
};

watch(
    () => props.docked,
    (docked) => docked && close()
);

const onOutside = (e: PointerEvent) => {
    if (wrapper.value && !e.composedPath().includes(wrapper.value)) close();
};
watch(open, (isOpen) => {
    if (isOpen) window.addEventListener('pointerdown', onOutside, true);
    else window.removeEventListener('pointerdown', onOutside, true);
});
onUnmounted(() => window.removeEventListener('pointerdown', onOutside, true));
</script>

<template>
    <div
        ref="wrapper"
        class="relative"
    >
        <button
            ref="button"
            type="button"
            class="flex items-center gap-1 sm:gap-1.5 max-w-[10.5rem] sm:max-w-[18rem] md:max-w-[22rem] h-7 px-2 rounded-md text-(--lens-strong) font-mono text-ld-xs cursor-pointer hover:bg-(--lens-raised)"
            data-lens-part="request-button"
            :title="docked ? (panelOpen ? 'Hide requests' : 'Show requests') : 'Pick a request'"
            :aria-expanded="docked ? panelOpen : open"
            :aria-haspopup="docked ? undefined : 'listbox'"
            @click="toggle"
        >
            <template v-if="current">
                <span
                    class="shrink-0 font-semibold"
                    :class="methodColor(methodOf(current.r))"
                    >{{ methodOf(current.r) }}</span
                >
                <span class="min-w-0 truncate">{{ pathOf(current.r) }}</span>
                <span
                    class="hidden sm:inline shrink-0 text-faint tabular-nums"
                    :title="`Request ${current.n} of ${requests.length}`"
                    >{{ current.n }}/{{ requests.length }}</span
                >
                <span
                    v-if="newCount"
                    class="shrink-0 px-1.5 py-px rounded-md bg-(--lens-accent-soft) text-(--lens-accent-text) ring-1 ring-inset ring-(--lens-accent-ring) text-[10px] font-semibold tabular-nums"
                    >+{{ newCount }}</span
                >
            </template>
            <template v-else>
                <span>All requests</span>
                <span class="shrink-0 text-muted tabular-nums">{{ requests.length }}</span>
            </template>
            <svg
                class="w-3 h-3 shrink-0 text-muted transition-transform"
                :class="docked ? (panelOpen ? '-rotate-90' : 'rotate-90') : ''"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
            >
                <path d="M6 9l6 6 6-6" />
            </svg>
        </button>

        <div
            v-if="open && !docked"
            class="absolute z-40 flex flex-col w-[min(30rem,calc(100vw-0.75rem))] rounded-ld-lg border border-(--lens-line-strong) bg-(--lens-popover) shadow-lg overflow-hidden text-ld-md text-base-content"
            data-lens-part="request-picker"
            :class="[
                alignLeft ? 'left-0' : 'right-0',
                upward ? 'bottom-[calc(100%+0.375rem)]' : 'top-[calc(100%+0.375rem)]'
            ]"
            :style="{ maxHeight }"
        >
            <RequestList
                mode="popover"
                :requests="requests"
                :selected-id="selectedId"
                :counts="counts"
                :n-plus-one="nPlusOne"
                :unread="unread"
                :new-count="newCount"
                :scope="scope"
                :scope-counts="scopeCounts"
                @select="pick"
                @latest="
                    emit('latest');
                    close(true);
                "
                @menu="(id, x, y) => emit('menu', id, x, y)"
                @read-all="emit('read-all')"
                @scope="emit('scope', $event)"
                @close="close(true)"
            />
        </div>
    </div>
</template>
