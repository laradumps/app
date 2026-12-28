<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { PlusIcon } from '@heroicons/vue/24/outline';
import { useI18n } from 'vue-i18n';
import { ipc } from '@/ipc/client';
import { useProjectShelfStore } from '@/store/project-shelf';
import { projectTitle, useProjectSwitching } from '@/composables/useProjectSwitching';
import { projectInitials, railShortcutIndex } from '@/utils/projectRail';
import { modKey } from '@ui/composables/useWindowsNative';
import { appPlatform } from '../../../shared/platform';

defineProps<{ visible: boolean }>();

const shelfStore = useProjectShelfStore();
const { t } = useI18n();
const { sortedProjects, openPath, removeProject, popupProjects } = useProjectSwitching({ listOnly: true });
const icons = ref<Record<string, string | null>>({});

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

const projects = computed(() =>
    shelfStore.rail.map((path, index) => {
        const icon = icons.value[path];
        const shared = shelfStore.rail.some((other) => other !== path && icons.value[other] === icon);
        const keys = appPlatform === 'darwin' ? `⌥⌘${index + 1}` : `Ctrl+Alt+${index + 1}`;
        const title = projectTitle(nameOf(path));

        return {
            path,
            title,
            tooltip: [index < 9 ? `${title} (${keys})` : title, path].join('\n'),
            icon: shared ? null : icon,
            initials: projectInitials(nameOf(path)),
            unseen: shelfStore.unseen[path] ?? 0
        };
    })
);

const open = (path: string) => {
    if (path !== shelfStore.shown) openPath(path);
};

const onOpenRequest = (event: Event) => open((event as CustomEvent<string>).detail);

const below = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: rect.left, y: rect.bottom + 4 };
};

const openAddMenu = (event: MouseEvent) =>
    popupProjects(
        below(event),
        sortedProjects.value.filter(({ path }) => !shelfStore.rail.includes(path))
    );

const openProjectMenu = async (event: MouseEvent, path: string, title: string) => {
    const picked = await ipc.invoke('menu:popup', {
        ...below(event),
        items: [{ id: 'remove', label: `${t('remove')} “${title}”…` }]
    });
    if (picked === 'remove') removeProject({ project: nameOf(path), path });
};

const onKeys = (event: KeyboardEvent) => {
    const index = railShortcutIndex(event, modKey(event));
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

onMounted(() => {
    window.addEventListener('keydown', onKeys);
    window.addEventListener('ld-open-project', onOpenRequest);
});
onUnmounted(() => {
    window.removeEventListener('keydown', onKeys);
    window.removeEventListener('ld-open-project', onOpenRequest);
});
</script>

<template>
    <nav
        v-if="visible"
        data-ld-part="project-rail"
        :aria-label="$t('projects.title')"
        class="flex w-13 shrink-0 flex-col items-center gap-3 overflow-y-auto border-r border-base-content/10 py-3"
    >
        <button
            type="button"
            data-ld-part="project-add"
            aria-haspopup="menu"
            :title="$t('projects.new')"
            :aria-label="$t('projects.new')"
            class="flex size-8 shrink-0 items-center justify-center rounded-lg text-base-content/60 hover:bg-base-content/10 hover:text-base-content focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-base-content"
            @click="openAddMenu"
        >
            <PlusIcon
                class="size-4"
                aria-hidden="true"
            />
        </button>
        <button
            v-for="project in projects"
            :key="project.path"
            type="button"
            :title="project.tooltip"
            :aria-label="
                project.unseen
                    ? `${project.title}, ${$t('projects.new_items', { count: project.unseen })}`
                    : project.title
            "
            :aria-current="project.path === shelfStore.shown ? 'true' : undefined"
            class="relative flex size-8 shrink-0 items-center justify-center rounded-lg text-ld-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-base-content"
            :class="
                project.path === shelfStore.shown
                    ? 'bg-base-content/10 text-base-content outline-2 outline-offset-1 outline-primary'
                    : 'bg-base-content/5 text-base-content/75 hover:bg-base-content/10 hover:text-base-content'
            "
            @click="open(project.path)"
            @contextmenu.prevent="openProjectMenu($event, project.path, project.title)"
        >
            <img
                v-if="project.icon"
                :src="project.icon"
                alt=""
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
                class="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.6875rem] ring-2 ring-base-200 leading-none tabular-nums"
                style="color: contrast-color(var(--color-primary))"
                >{{ project.unseen > 99 ? '99+' : project.unseen }}</span
            >
        </button>
    </nav>
</template>
