<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import RequestList from '../../../lens/RequestList.vue';
import RequestPicker from '../../../lens/RequestPicker.vue';
import type { RequestRecord } from '../../../lens/request-tree';
import { clampSidebar, useRequestSidebar } from '@/composables/useRequestSidebar';

defineProps<{
    requests: RequestRecord[];
    selectedId: string | null;
    counts: Record<string, Partial<Record<string, number>>>;
    nPlusOne: Set<string>;
    newCount: number;
}>();
const emit = defineEmits<{ select: [id: string]; latest: []; seen: [] }>();

const MIN_ROOM = 760;

const { docked, open, width, save, reset } = useRequestSidebar();
const root = ref<HTMLElement | null>(null);
const picker = ref<InstanceType<typeof RequestPicker> | null>(null);
const paneWidth = ref(0);
const hasRoom = computed(() => paneWidth.value >= MIN_ROOM);
const isDocked = computed(() => docked.value && hasRoom.value);
const sidebarWidth = computed(() => clampSidebar(width.value, paneWidth.value));

let observer: ResizeObserver | null = null;
onMounted(() => {
    paneWidth.value = root.value?.clientWidth ?? 0;
    observer = new ResizeObserver(([entry]) => (paneWidth.value = entry.contentRect.width));
    if (root.value) observer.observe(root.value);
});
onUnmounted(() => observer?.disconnect());

const toggleDock = async () => {
    docked.value = !docked.value;
    open.value = true;
    save();
    if (docked.value) return;
    await nextTick();
    picker.value?.openPicker();
};
const togglePanel = () => {
    open.value = !open.value;
    save();
};

const resizing = ref(false);
const startResize = (event: PointerEvent) => {
    const handle = event.currentTarget as HTMLElement;
    const startX = event.clientX;
    const startWidth = sidebarWidth.value;
    resizing.value = true;
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => (width.value = clampSidebar(startWidth + startX - e.clientX, paneWidth.value));
    const stop = () => {
        resizing.value = false;
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('lostpointercapture', stop);
        save();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', stop);
};
</script>

<template>
    <div
        ref="root"
        class="flex-1 min-h-0 flex flex-col"
    >
        <div
            v-if="requests.length"
            class="shrink-0 flex items-center h-10 px-2 border-b border-line text-xs"
        >
            <RequestPicker
                ref="picker"
                :requests="requests"
                :selected-id="selectedId"
                :counts="counts"
                :n-plus-one="nPlusOne"
                max-height="60vh"
                :docked="isDocked"
                :panel-open="open"
                :upward="false"
                :new-count="newCount"
                :dockable="hasRoom"
                @select="emit('select', $event)"
                @latest="emit('latest')"
                @seen="emit('seen')"
                @toggle-panel="togglePanel"
                @dock="toggleDock"
            />
        </div>
        <div class="flex-1 min-h-0 flex">
            <div class="flex-1 min-w-0 min-h-0">
                <slot />
            </div>
            <aside
                v-if="isDocked && open && requests.length"
                class="relative shrink-0 flex flex-col min-h-0 border-l border-line bg-base-100 text-ld-md"
                :style="{ width: `${sidebarWidth}px` }"
                data-lens-part="requests"
                aria-label="Requests"
            >
                <div
                    class="group absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize select-none touch-none"
                    role="separator"
                    aria-orientation="vertical"
                    title="Drag to resize, double-click to reset"
                    @pointerdown.prevent="startResize"
                    @dblclick="reset"
                >
                    <div
                        class="mx-auto h-full w-0.5 transition-colors group-hover:bg-base-content/20"
                        :class="{ 'bg-base-content/20': resizing }"
                    ></div>
                </div>
                <RequestList
                    mode="panel"
                    :requests="requests"
                    :selected-id="selectedId"
                    :counts="counts"
                    :n-plus-one="nPlusOne"
                    :new-count="newCount"
                    dockable
                    @select="emit('select', $event)"
                    @seen="emit('seen')"
                    @latest="emit('latest')"
                    @dock="toggleDock"
                />
            </aside>
        </div>
    </div>
</template>
