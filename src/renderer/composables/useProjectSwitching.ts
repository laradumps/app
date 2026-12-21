import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { IpcRendererEvent } from 'electron';
import { useCurrentProject } from '@ui/stores/current-project';
import { isSpecialEnvironment } from '@/constants';

export interface Project {
    path: string;
    project: string;
}

export const projectTitle = (name: string): string =>
    (name || '').replace(/[-_.]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

type Hooks = {
    onActivate?: (project: Project) => void;
    onAdded?: (project: Project) => void;
    onRemove?: (project: Project) => void;
};

export function useProjectSwitching(hooks: Hooks = {}) {
    const { t } = useI18n();
    const currentProjectStore = useCurrentProject();
    const projects = ref<Project[]>([]);

    const sortedProjects = computed(() =>
        [...projects.value].sort((a, b) => a.project.localeCompare(b.project, undefined, { sensitivity: 'base' }))
    );

    const applyActiveProject = (project: Project) => {
        currentProjectStore.set(project);
        window.ipcRenderer.send('storage.set-active', project.project);
        window.ipcRenderer.send('storage.get-environments', project.path);
        window.ipcRenderer.send('storage.get-yaml', project.path);
        hooks.onActivate?.(project);
    };

    const setActiveProject = async (project: Project, force = false) => {
        if (project?.path && window.ipcRenderer?.invoke) {
            const isCurrent = () => currentProjectStore.projectInfo?.path === project.path;
            const wasCurrent = isCurrent();
            const res = await window.ipcRenderer.invoke('storage.validate-project', {
                project: project.project,
                path: project.path,
                force
            });
            // Another project became active while this one was being checked again: going back would drop its dumps.
            if (wasCurrent && !isCurrent()) return;
            if (res?.status === 'removed') {
                const fallback = projects.value.find(
                    (p) => p.project !== project.project && p.path !== project.path
                );
                if (fallback) {
                    await setActiveProject(fallback, false);
                } else {
                    currentProjectStore.remove();
                    hooks.onActivate?.({ project: '', path: '' });
                }
                return;
            }
            if (res?.status === 'cancelled') {
                return;
            }
            if (res?.project) {
                applyActiveProject(res.project);
                return;
            }
        }
        applyActiveProject(project);
    };

    const onProjects = (_: IpcRendererEvent, stored: Record<string, string>) => {
        if (!stored || typeof stored !== 'object') return;
        projects.value = Object.entries(stored).map(([project, path]) => ({ project, path }));
        const found = projects.value.find((p) => p.path === currentProjectStore.projectInfo?.path);
        if (found) setActiveProject(found, false);
    };

    const onActiveSet = (_: IpcRendererEvent, project: Project) => {
        if (project?.path) setActiveProject(project, false);
    };

    const onAdded = (_: IpcRendererEvent, project: Project) => {
        window.ipcRenderer.send('storage.get');
        if (!project?.path) return;
        setActiveProject(project, false);
        hooks.onAdded?.(project);
    };

    const onEnvironments = (_: IpcRendererEvent, envs: any[]) => {
        if (!Array.isArray(envs)) return;
        for (const env of envs) {
            if (!isSpecialEnvironment(env.value)) window.dispatchEvent(new CustomEvent('add-screen', { detail: env }));
        }
    };

    const popupProjects = async (position: { x: number; y: number }, list: Project[] = sortedProjects.value) => {
        const current = currentProjectStore.projectInfo?.project ? currentProjectStore.projectInfo : null;
        const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
            ...position,
            items: [
                ...list.map((project) => ({
                    id: project.path,
                    label: projectTitle(project.project),
                    checked: project.path === current?.path,
                    projectIcon: project.path
                })),
                ...(list.length ? [{ separator: true }] : []),
                { id: '__add', label: `${t('projects.new')}…` },
                ...(current && hooks.onRemove
                    ? [{ id: '__remove', label: `${t('remove')} “${projectTitle(current.project)}”…` }]
                    : [])
            ]
        });

        if (picked === '__add') window.ipcRenderer.send('main:project-setup');
        else if (picked === '__remove' && current) hooks.onRemove?.(current);
        else if (picked) {
            const project = projects.value.find((p) => p.path === picked);
            if (project) await setActiveProject(project, true);
        }
    };

    onMounted(() => {
        window.ipcRenderer.on('storage.get.reply', onProjects);
        window.ipcRenderer.on('storage.set-active.reply', onActiveSet);
        window.ipcRenderer.on('app-setting:project-added', onAdded);
        window.ipcRenderer.on('storage.get-environments.reply', onEnvironments);
        if (currentProjectStore.projectInfo?.path) setActiveProject(currentProjectStore.projectInfo, false);
        window.ipcRenderer.send('storage.get');
    });

    onUnmounted(() => {
        window.ipcRenderer.off('storage.get.reply', onProjects);
        window.ipcRenderer.off('storage.set-active.reply', onActiveSet);
        window.ipcRenderer.off('app-setting:project-added', onAdded);
        window.ipcRenderer.off('storage.get-environments.reply', onEnvironments);
    });

    return { projects, sortedProjects, setActiveProject, popupProjects };
}
