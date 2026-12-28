import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { IpcRendererEvent } from 'electron';
import { useCurrentProject } from '@ui/stores/current-project';
import { isSpecialEnvironment } from '@/constants';
import { useProjectShelf } from '@/composables/useProjectShelf';
import { useProjectShelfStore } from '@/store/project-shelf';
import { projectKey, sameProject } from '@shared/project-path';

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
    listOnly?: boolean;
};

export function useProjectSwitching(hooks: Hooks = {}) {
    const { t } = useI18n();
    const currentProjectStore = useCurrentProject();
    const { forget } = useProjectShelf();
    const shelfStore = useProjectShelfStore();
    const projects = ref<Project[]>([]);

    const sortedProjects = computed(() =>
        [...projects.value].sort((a, b) => a.project.localeCompare(b.project, undefined, { sensitivity: 'base' }))
    );

    const applyActiveProject = (project: Project) => {
        currentProjectStore.set(project);
        window.ipcRenderer.send('storage.get-environments', project.path);
        window.ipcRenderer.send('storage.get-yaml', project.path);
        hooks.onActivate?.(project);
    };

    const setActiveProject = async (project: Project, force = false) => {
        const hasSent = shelfStore.senders.includes(projectKey(project?.path));
        if (project?.path && !hasSent && window.ipcRenderer?.invoke) {
            const isCurrent = () => sameProject(currentProjectStore.projectInfo?.path, project.path);
            const wasCurrent = isCurrent();
            const res = await window.ipcRenderer.invoke('storage.validate-project', {
                project: project.project,
                path: project.path,
                force
            });
            // Another project became active while this one was being checked again.
            if (wasCurrent && !isCurrent()) return;
            if (res?.status === 'removed') {
                forget(project.path);
                const fallback = projects.value.find(
                    (p) => p.project !== project.project && !sameProject(p.path, project.path)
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
        projects.value = Object.entries(stored).map(([project, path]) => ({ project, path: projectKey(path) }));
        if (hooks.listOnly) return;
        const found = projects.value.find((p) => p.path === currentProjectStore.projectInfo?.path);
        if (found) setActiveProject(found, false);
    };

    const onlySent = (project: Project & { received?: boolean }) => {
        const current = currentProjectStore.projectInfo?.path;
        return !!project.received && !!current && !sameProject(current, project.path);
    };

    const onActiveSet = (_: IpcRendererEvent, { received, ...project }: Project & { received?: boolean }) => {
        if (project.path && !onlySent({ ...project, received })) setActiveProject(project, false);
    };

    const openPath = (path: string) =>
        setActiveProject(
            projects.value.find((item) => sameProject(item.path, path)) ?? {
                project: path.split(/[\\/]/).pop() ?? '',
                path
            },
            false
        );

    const removeProject = (project: Project) => {
        window.ipcRenderer.send('main:dialog', {
            buttons: [t('yes'), t('no')],
            title: t('projects.remove_title'),
            message: t('projects.remove_message', { name: projectTitle(project.project) })
        });

        const onChoice = (_: IpcRendererEvent, choice: number) => {
            window.ipcRenderer.off('main:dialog-choice', onChoice);
            if (choice !== 0) return;

            window.ipcRenderer.send('storage.remove', project.path);
            forget(project.path);
            window.ipcRenderer.send('storage.get');

            if (!sameProject(currentProjectStore.projectInfo?.path, project.path)) return;
            const others = projects.value.filter((item) => !sameProject(item.path, project.path));
            const next = others.find((item) => shelfStore.rail.includes(item.path)) ?? others[0];
            if (next) setActiveProject(next);
            else currentProjectStore.remove();
        };

        window.ipcRenderer.on('main:dialog-choice', onChoice);
    };

    const onAdded = (_: IpcRendererEvent, { received, ...project }: Project & { received?: boolean }) => {
        window.ipcRenderer.send('storage.get');
        if (!project.path || onlySent({ ...project, received })) return;
        setActiveProject(project, false);
        hooks.onAdded?.(project);
    };

    const onEnvironments = (_: IpcRendererEvent, envs: any[]) => {
        if (!Array.isArray(envs)) return;
        for (const env of envs) {
            if (!isSpecialEnvironment(env.value)) window.dispatchEvent(new CustomEvent('add-screen', { detail: env }));
        }
    };

    const popupProjects = async (
        position: { x: number; y: number },
        list: Project[] = sortedProjects.value,
        addLabel = t('projects.new')
    ) => {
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
                { id: '__add', label: `${addLabel}…` },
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
        if (hooks.listOnly) {
            window.ipcRenderer.send('storage.get');
            return;
        }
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

    return { projects, sortedProjects, setActiveProject, openPath, removeProject, popupProjects };
}
