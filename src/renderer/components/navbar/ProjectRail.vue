<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { PlusIcon } from '@heroicons/vue/24/outline';
import { useI18n } from 'vue-i18n';
import { ipc } from '@/ipc/client';
import { useProjectShelfStore } from '@/store/project-shelf';
import { focusTabs } from '@/composables/useProjectRail';
import { projectTitle, useProjectSwitching } from '@/composables/useProjectSwitching';
import { moveTo, orderRail, projectInitials, projectName, railShortcutIndex } from '@/utils/projectRail';
import { appPlatform } from '../../../shared/platform';

defineProps<{ visible: boolean }>();

const shelfStore = useProjectShelfStore();
const { t } = useI18n();
const { sortedProjects, openPath, removeProject, popupProjects } = useProjectSwitching({ listOnly: true });
const icons = ref<Record<string, string | null>>({});

const savedOrder = ref<string[]>([]);
const list = ref<HTMLElement | null>(null);
const dragging = ref<string | null>(null);
const ghostTop = ref(0);
const ghostLeft = ref(0);
let stopDrag: (() => void) | null = null;
let justDragged = false;

const rail = computed(() => orderRail(shelfStore.rail, savedOrder.value));

const place = (path: string, index: number) => {
    const onRail = moveTo(rail.value, path, index).map(projectName);
    savedOrder.value = [...onRail, ...savedOrder.value.filter((name) => !onRail.includes(name))];
};

const saveOrder = () => {
    window.ipcRenderer.send('storage.set-projects-order', [...savedOrder.value]);
    window.ipcRenderer.send('storage.get-projects-order');
};

const onOrder = (_event: unknown, order: unknown) => {
    if (Array.isArray(order)) savedOrder.value = order;
};

const onMoveKey = async (event: KeyboardEvent, path: string, step: number) => {
    const button = event.currentTarget as HTMLElement;
    place(path, rail.value.indexOf(path) + step);
    saveOrder();
    await nextTick();
    button.focus();
};

const onPointerDown = (event: PointerEvent, path: string) => {
    if (event.button !== 0 || rail.value.length < 2) return;
    const before = savedOrder.value;
    const startY = event.clientY;
    const grabbedAt = startY - (event.currentTarget as HTMLElement).getBoundingClientRect().top;

    const finish = (keep: boolean) => {
        stopDrag?.();
        if (!dragging.value) return;
        dragging.value = null;
        document.body.style.cursor = '';
        justDragged = true;
        setTimeout(() => (justDragged = false));
        if (keep) saveOrder();
        else savedOrder.value = before;
    };
    const onMove = (move: PointerEvent) => {
        if (!dragging.value && Math.abs(move.clientY - startY) < 6) return;
        if (!list.value) return;
        dragging.value = path;
        document.body.style.cursor = 'grabbing';
        const box = list.value.getBoundingClientRect();
        ghostTop.value = Math.min(Math.max(move.clientY - grabbedAt, box.top), box.bottom - 32);
        const others = [...list.value.querySelectorAll<HTMLElement>('[data-project]')].filter(
            (item) => item.dataset.project !== path
        );
        ghostLeft.value = box.left + 10;
        const pointer = move.clientY - box.top + list.value.scrollTop;
        const index = others.filter((item) => pointer > item.offsetTop + item.offsetHeight / 2).length;
        if (index !== rail.value.indexOf(path)) place(path, index);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onEscape = (key: KeyboardEvent) => key.key === 'Escape' && finish(false);

    stopDrag?.();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onEscape);
    stopDrag = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onEscape);
        stopDrag = null;
    };
};

const onClick = (path: string) => {
    if (!justDragged) open(path);
};

const projects = computed(() =>
    rail.value.map((path, index) => {
        const icon = icons.value[path];
        const shared = shelfStore.rail.some((other) => other !== path && icons.value[other] === icon);
        const keys = appPlatform === 'darwin' ? `⌃${index + 1}` : `Alt+${index + 1}`;
        const title = projectTitle(projectName(path));

        return {
            path,
            title,
            tooltip: [index < 9 ? `${title} (${keys})` : title, path].join('\n'),
            icon: shared ? null : icon,
            initials: projectInitials(projectName(path)),
            unseen: shelfStore.unseen[path] ?? 0
        };
    })
);

const dragged = computed(() => projects.value.find((project) => project.path === dragging.value));

const open = (path: string) => {
    if (path !== shelfStore.shown) openPath(path);
};

const onStep = async (path: string, step: number) => {
    const next = rail.value[rail.value.indexOf(path) + step];
    if (!next) return;
    open(next);
    await nextTick();
    list.value?.querySelector<HTMLElement>(`[data-project="${CSS.escape(next)}"]`)?.focus();
};

const onOpenRequest = (event: Event) => open((event as CustomEvent<string>).detail);

const below = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: rect.left, y: rect.bottom + 4 };
};

const offRail = computed(() => sortedProjects.value.filter(({ path }) => !shelfStore.rail.includes(path)));

const addProject = (event: MouseEvent) => {
    if (offRail.value.length) popupProjects(below(event), offRail.value, t('projects.choose_folder'));
    else window.ipcRenderer.send('main:project-setup');
};

const openProjectMenu = async (event: MouseEvent, path: string, title: string) => {
    const picked = await ipc.invoke('menu:popup', {
        ...below(event),
        items: [{ id: 'remove', label: `${t('remove')} “${title}”…` }]
    });
    if (picked === 'remove') removeProject({ project: projectName(path), path });
};

const onKeys = (event: KeyboardEvent) => {
    const index = railShortcutIndex(event, appPlatform === 'darwin');
    if (index === -1 || projects.value.length < 2 || !projects.value[index]) return;
    event.preventDefault();
    open(projects.value[index].path);
};

watch(
    () => [...shelfStore.rail],
    async (paths) => {
        for (const path of paths) {
            if (path in icons.value) continue;
            icons.value[path] = null;
            icons.value[path] = (await ipc.invoke('main:project-icon', path)) as string | null;
        }
    },
    { immediate: true }
);

watch(
    () => shelfStore.shown,
    () => nextTick(() => list.value?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }))
);

onMounted(() => {
    window.ipcRenderer.on('storage.get-projects-order', onOrder);
    window.ipcRenderer.send('storage.get-projects-order');
    window.addEventListener('keydown', onKeys);
    window.addEventListener('ld-open-project', onOpenRequest);
});
onUnmounted(() => {
    stopDrag?.();
    window.ipcRenderer.off('storage.get-projects-order', onOrder);
    window.removeEventListener('keydown', onKeys);
    window.removeEventListener('ld-open-project', onOpenRequest);
});
</script>

<template>
    <nav
        v-if="visible"
        ref="list"
        data-ld-part="project-rail"
        :aria-label="$t('projects.title')"
        class="relative flex w-13 shrink-0 flex-col items-center gap-3 overflow-y-auto [scrollbar-width:none] border-r border-base-content/10 py-3"
        @keydown.left.exact.prevent.stop
        @keydown.right.exact.prevent.stop="focusTabs()"
    >
        <button
            type="button"
            data-ld-part="project-add"
            :aria-haspopup="offRail.length ? 'menu' : undefined"
            :aria-label="$t('projects.new')"
            class="flex size-8 shrink-0 items-center justify-center rounded-lg text-base-content/60 hover:bg-base-content/10 hover:text-base-content focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-base-content"
            @click="addProject"
        >
            <PlusIcon
                class="size-4"
                aria-hidden="true"
            />
        </button>
        <TransitionGroup move-class="transition-transform duration-150 motion-reduce:transition-none">
            <button
                v-for="project in projects"
                :key="project.path"
                type="button"
                :data-project="project.path"
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                :title="
                    project.unseen
                        ? `${project.tooltip}\n${$t('projects.new_items', { count: project.unseen })}`
                        : project.tooltip
                "
                :aria-label="
                    project.unseen
                        ? `${project.title}, ${$t('projects.new_items', { count: project.unseen })}`
                        : project.title
                "
                :aria-current="project.path === shelfStore.shown ? 'true' : undefined"
                class="relative flex size-8 shrink-0 scroll-my-3 items-center justify-center rounded-lg text-ld-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-base-content"
                :class="[
                    project.path === shelfStore.shown
                        ? 'bg-base-content/10 text-base-content outline-2 outline-offset-1 outline-primary'
                        : 'bg-base-content/5 text-base-content/75 hover:bg-base-content/10 hover:text-base-content',
                    { 'opacity-30 grayscale': dragging === project.path }
                ]"
                @click="onClick(project.path)"
                @pointerdown="onPointerDown($event, project.path)"
                @keydown.up.exact.prevent.stop="onStep(project.path, -1)"
                @keydown.down.exact.prevent.stop="onStep(project.path, 1)"
                @keydown.alt.up.exact.prevent="onMoveKey($event, project.path, -1)"
                @keydown.alt.down.exact.prevent="onMoveKey($event, project.path, 1)"
                @contextmenu.prevent="openProjectMenu($event, project.path, project.title)"
            >
                <img
                    v-if="project.icon"
                    :src="project.icon"
                    alt=""
                    draggable="false"
                    class="size-5 rounded-sm"
                />
                <span
                    v-else
                    aria-hidden="true"
                    >{{ project.initials }}</span
                >
                <span
                    v-if="project.unseen"
                    data-ld-part="project-unseen"
                    aria-hidden="true"
                    class="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-success ring-2 ring-base-200"
                ></span>
            </button>
        </TransitionGroup>
        <div
            v-if="dragged"
            data-ld-part="project-ghost"
            aria-hidden="true"
            class="pointer-events-none fixed z-500 flex items-center gap-2 rounded-lg border border-base-content/15 bg-base-100 pr-3 text-ld-sm font-semibold text-base-content shadow-lg"
            :style="{ top: `${ghostTop}px`, left: `${ghostLeft}px` }"
        >
            <span class="flex size-8 items-center justify-center">
                <img
                    v-if="dragged.icon"
                    :src="dragged.icon"
                    alt=""
                    class="size-5 rounded-sm"
                />
                <template v-else>{{ dragged.initials }}</template>
            </span>
            {{ dragged.title }}
        </div>
    </nav>
</template>
