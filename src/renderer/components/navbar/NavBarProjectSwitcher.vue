<script setup lang="ts">
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, FolderIcon, PlusIcon, TrashIcon } from '@heroicons/vue/24/outline';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { IpcRendererEvent } from 'electron';
import ProjectInstall from '@/components/navbar/ProjectInstall.vue';
import { projectTitle, useProjectSwitching, type Project } from '@/composables/useProjectSwitching';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { useOnboardingStore } from '@/store/onboarding';
import { useWindowsNative } from '@ui/composables/useWindowsNative';
import { useCurrentProject } from '@ui/stores/current-project';
import { useProjectShelf } from '@/composables/useProjectShelf';

const props = withDefaults(defineProps<{ variant?: 'footer' | 'title'; subtitle?: string }>(), {
    variant: 'footer',
    subtitle: ''
});

const { layout } = useThemeLayout();
const onboarding = useOnboardingStore();
const { t } = useI18n();

const IPC_EVENTS = {
    STORAGE_GET: 'storage.get',
    STORAGE_SET_PROJECTS_ORDER: 'storage.set-projects-order',
    STORAGE_GET_PROJECTS_ORDER: 'storage.get-projects-order',

    MAIN_DIALOG: 'main:dialog',
    MAIN_DIALOG_CHOICE: 'main:dialog-choice',

    STORAGE_REMOVE: 'storage.remove',
    MAIN_PROJECT_SETUP: 'main:project-setup'
} as const;

const currentProjectStore = useCurrentProject();
const { forget } = useProjectShelf();
const selectedProject = ref<Project>({} as Project);
const isNewProject = ref(false);
const windowHeight = ref(window.innerHeight);
const contextMenuProject = ref<Project | null>(null);
const contextMenuPosition = ref({ x: 0, y: 0 });
const projectInstallRef = ref<InstanceType<typeof ProjectInstall> | null>(null);

const {
    projects,
    sortedProjects,
    setActiveProject,
    popupProjects: popup
} = useProjectSwitching({
    onActivate: (project) => {
        selectedProject.value = project;
        projectInstallRef.value?.closeModal();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    },
    onAdded: async () => {
        if (onboarding.active) return;
        const { default: JSConfetti } = await import('js-confetti');
        new JSConfetti().addConfetti();
        onProjectAdded();
    },
    onRemove: (project) => removeProject(project)
});

const projectsOrder = ref<string[]>([]);
const listbox = ref<HTMLElement | null>(null);

const moveFocus = (step: number) => {
    const options = [...(listbox.value?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const current = options.indexOf(document.activeElement as HTMLElement);
    const next = current === -1 ? options.findIndex((o) => o.ariaSelected === 'true') : current + step;
    options[(Math.max(next, 0) + options.length) % options.length]?.focus();
};

const closeMenu = () => (document.activeElement as HTMLElement | null)?.blur();

const handleProjectsOrderReply = (_: IpcRendererEvent, payload: any) => {
    if (Array.isArray(payload)) {
        projectsOrder.value = payload;
    } else if (payload && typeof payload === 'object' && Array.isArray(payload.all)) {
        projectsOrder.value = payload.all;
    }
};

onMounted(() => {
    window.ipcRenderer.on(IPC_EVENTS.STORAGE_GET_PROJECTS_ORDER, handleProjectsOrderReply);
    window.addEventListener('resize', updateHeight);
    window.addEventListener('click', closeContextMenu);
    window.ipcRenderer.send(IPC_EVENTS.STORAGE_GET_PROJECTS_ORDER);
});

onUnmounted(() => {
    window.removeEventListener('resize', updateHeight);
    window.removeEventListener('click', closeContextMenu);
    window.ipcRenderer.off(IPC_EVENTS.STORAGE_GET_PROJECTS_ORDER, handleProjectsOrderReply);
});

const updateHeight = () => {
    windowHeight.value = window.innerHeight;
};

const formattedName = (name: string): string => name?.replace(/[-_.]/g, ' ') || '';

const applyOrder = (list: Project[], order: string[]): Project[] => {
    if (!order || order.length === 0) return list;
    const idx = new Map<string, number>();
    order.forEach((name, i) => idx.set(name, i));
    return [...list].sort((a, b) => {
        const ai = idx.has(a.project) ? (idx.get(a.project) as number) : Number.MAX_SAFE_INTEGER;
        const bi = idx.has(b.project) ? (idx.get(b.project) as number) : Number.MAX_SAFE_INTEGER;
        if (ai === bi) return a.project.localeCompare(b.project, undefined, { sensitivity: 'base' });
        return ai - bi;
    });
};

const orderedProjects = computed(() => {
    return applyOrder(sortedProjects.value, projectsOrder.value);
});

const projDrag = ref<{ index: number | null }>({ index: null });

const onProjectDragStart = (index: number) => {
    projDrag.value = { index };
};

const onProjectDrop = (dropIndex: number) => {
    const index = projDrag.value.index;
    if (index === null) return;

    const working = [...projectsOrder.value];
    const visible = orderedProjects.value.map((p) => p.project);
    const currentOrder = working.length ? working.filter((n) => visible.includes(n)) : visible.slice();

    const [moved] = currentOrder.splice(index, 1);
    currentOrder.splice(dropIndex, 0, moved);

    projectsOrder.value = currentOrder;
    window.ipcRenderer.send(IPC_EVENTS.STORAGE_SET_PROJECTS_ORDER, currentOrder);
    projDrag.value = { index: null };
};

const addProject = () => {
    window.ipcRenderer.send(IPC_EVENTS.MAIN_PROJECT_SETUP);
};

const openContextMenu = (event: MouseEvent, project: Project) => {
    event.preventDefault();
    event.stopPropagation();

    const rect = (event.target as HTMLElement).getBoundingClientRect();
    contextMenuProject.value = project;
    contextMenuPosition.value = {
        x: rect.left,
        y: rect.bottom + 4
    };
};

const closeContextMenu = () => {
    contextMenuProject.value = null;
};

const handleContextMenuClick = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (contextMenuProject.value) {
        removeProject(contextMenuProject.value);
    }
};

const onProjectAdded = () => {
    isNewProject.value = true;
    setTimeout(() => (isNewProject.value = false), 5000);
};

const winNative = useWindowsNative();

const popupProjects = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    popup({ x: rect.left, y: rect.bottom + 4 }, orderedProjects.value);
};

const removeProject = (project: Project) => {
    const projectPath = project.path;

    window.ipcRenderer.send(IPC_EVENTS.MAIN_DIALOG, {
        buttons: [t('yes'), t('no')],
        title: t('projects.remove_title'),
        message: t('projects.remove_message', { name: formattedName(project.project) })
    });

    const removeHandler = (_: Event, choice: number) => {
        window.ipcRenderer.off(IPC_EVENTS.MAIN_DIALOG_CHOICE, removeHandler);

        if (choice === 0) {
            window.ipcRenderer.send(IPC_EVENTS.STORAGE_REMOVE, projectPath);
            forget(projectPath);
            window.ipcRenderer.send(IPC_EVENTS.STORAGE_GET);

            const next = projects.value.find((item) => item.path !== projectPath);
            if (currentProjectStore.projectInfo?.path === projectPath) {
                if (next) setActiveProject(next);
                else {
                    currentProjectStore.remove();
                    selectedProject.value = {} as Project;
                }
            }
        }

        closeContextMenu();
    };

    window.ipcRenderer.on(IPC_EVENTS.MAIN_DIALOG_CHOICE, removeHandler);
};
</script>

<template>
    <button
        v-if="props.variant === 'title'"
        type="button"
        data-ld-part="project-picker"
        aria-haspopup="menu"
        :title="selectedProject.path"
        class="ld-mac-title group flex flex-col items-start min-w-0 px-1.5 -mx-1.5 py-0.5 rounded-md text-left cursor-default hover:bg-current/[0.06]"
        @click="popupProjects"
    >
        <span
            class="flex items-center gap-1 max-w-56 text-ld-md font-semibold leading-4"
            :class="{ 'text-error': !selectedProject.project }"
        >
            <span class="truncate">{{
                selectedProject.project ? projectTitle(selectedProject.project) : $t('no_project_selected')
            }}</span>
            <ChevronDownIcon
                class="size-3 shrink-0 opacity-50 group-hover:opacity-90"
                stroke-width="2.5"
                aria-hidden="true"
            />
        </span>
        <span
            v-if="subtitle"
            class="text-ld-xs leading-3.5 opacity-60 tabular-nums"
            >{{ subtitle }}</span
        >
    </button>
    <button
        v-else-if="winNative"
        type="button"
        data-ld-part="project-picker"
        aria-haspopup="menu"
        :title="selectedProject.path"
        class="inline-flex items-center gap-1.5 h-6 px-2 rounded-md font-medium capitalize hover:bg-base-content/10"
        :class="selectedProject.project ? 'text-base-content/70' : 'text-error'"
        @click="popupProjects"
    >
        <FolderIcon
            class="size-3.5 shrink-0"
            aria-hidden="true"
        />
        <span class="max-w-40 truncate">{{
            selectedProject.project ? formattedName(selectedProject.project) : $t('no_project_selected')
        }}</span>
        <ChevronUpIcon
            class="size-3 opacity-50"
            aria-hidden="true"
        />
    </button>
    <div
        v-else
        data-ld-part="project-picker"
        class="dropdown dropdown-top dropdown-end"
        @keydown.esc="closeMenu"
    >
        <div
            tabindex="0"
            role="button"
            aria-haspopup="listbox"
            :aria-label="$t('projects.title')"
            class="inline-flex items-center gap-1.5 h-6 px-2 rounded-md font-medium capitalize cursor-pointer transition-colors hover:bg-base-content/10 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary"
            :class="selectedProject.project ? 'text-base-content/70' : 'text-error'"
            @keydown.down.prevent="moveFocus(1)"
            @keydown.up.prevent="moveFocus(-1)"
        >
            <FolderIcon
                class="size-3.5 shrink-0"
                aria-hidden="true"
            />
            <span v-if="layout.tabs === 'taskbar'">Projects</span>
            <span
                v-else-if="selectedProject.project"
                v-text="formattedName(selectedProject.project)"
                :title="formattedName(selectedProject.project)"
                class="max-w-40 truncate"
            />
            <span v-else>{{ $t('no_project_selected') }}</span>
            <ChevronUpIcon
                class="size-3 opacity-50"
                aria-hidden="true"
            />
        </div>

        <div
            tabindex="-1"
            class="dropdown-content mb-2 z-[200] w-56 p-1 shadow-xl bg-base-100 rounded-lg border border-base-content/10"
        >
            <div class="flex items-center justify-between pl-2 pr-0.5 pb-1">
                <span
                    id="project-switcher-label"
                    class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/50"
                    >{{ $t('projects.title') }}</span
                >
                <button
                    type="button"
                    class="btn btn-ghost btn-xs btn-square text-base-content/60 hover:text-primary"
                    :aria-label="$t('projects.new')"
                    :title="$t('projects.new')"
                    @click="addProject()"
                >
                    <PlusIcon class="size-3.5" />
                </button>
            </div>

            <div
                ref="listbox"
                role="listbox"
                aria-labelledby="project-switcher-label"
                class="flex flex-col gap-px max-h-[32vh] overflow-y-auto overflow-x-hidden xdebug-projects-scroll"
                @keydown.down.prevent="moveFocus(1)"
                @keydown.up.prevent="moveFocus(-1)"
            >
                <div
                    v-for="(project, index) in orderedProjects"
                    :key="project.path + '-dropdown'"
                    role="option"
                    tabindex="0"
                    :aria-selected="selectedProject.path === project.path"
                    :title="project.path"
                    draggable="true"
                    class="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs cursor-pointer outline-none transition-colors hover:bg-base-content/5 focus-visible:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-primary/60"
                    :class="
                        selectedProject.path === project.path
                            ? 'text-base-content font-medium'
                            : 'text-base-content/70 hover:text-base-content'
                    "
                    @dragstart="onProjectDragStart(index)"
                    @dragover.prevent
                    @drop="onProjectDrop(index)"
                    @click="setActiveProject(project)"
                    @keydown.enter.prevent="setActiveProject(project)"
                    @keydown.space.prevent="setActiveProject(project)"
                    @keydown.delete.prevent="removeProject(project)"
                    @contextmenu="openContextMenu($event, project)"
                >
                    <span class="flex-1 truncate capitalize">{{ formattedName(project.project) }}</span>
                    <CheckIcon
                        v-if="selectedProject.path === project.path"
                        class="size-3.5 shrink-0 text-success"
                        aria-hidden="true"
                    />
                </div>
            </div>
        </div>

        <!-- Context Menu -->
        <Teleport to="body">
            <div
                v-if="contextMenuProject"
                class="fixed z-[300] bg-base-100 rounded-lg shadow-xl border border-base-content/10 py-1 min-w-[8.75rem]"
                :style="{ left: contextMenuPosition.x + 'px', top: contextMenuPosition.y + 'px' }"
                @click="handleContextMenuClick"
            >
                <button
                    type="button"
                    class="w-full flex items-center gap-2 px-3 py-2 text-xs text-error hover:bg-error/10 transition-colors"
                >
                    <TrashIcon class="size-4" />
                    <span>{{ $t('remove') }}</span>
                </button>
            </div>
        </Teleport>
    </div>

    <ProjectInstall
        ref="projectInstallRef"
        @project-added="onProjectAdded"
    />
</template>

<style scoped>
.xdebug-projects-scroll::-webkit-scrollbar {
    width: 6px;
}

.xdebug-projects-scroll::-webkit-scrollbar-track {
    background: transparent;
}

.xdebug-projects-scroll::-webkit-scrollbar-thumb {
    background-color: rgba(128, 128, 128, 0.35);
    border-radius: 9999px;
}

.xdebug-projects-scroll:hover::-webkit-scrollbar-thumb {
    background-color: rgba(128, 128, 128, 0.55);
}
</style>
