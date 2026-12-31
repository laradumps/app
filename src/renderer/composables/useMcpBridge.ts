import { toRaw } from 'vue';
import { ipc } from '@/ipc/client';
import { useSettingsStore } from '@ui/stores/settings';
import { useLogStore } from '@/store/logs';
import { usePayloadStore } from '@ui/stores/payload';
import { useCurrentProject } from '@ui/stores/current-project';
import { useProfileStore } from '@/store/profile';
import { useClearAll } from '@/composables/useClearAll';
import { useProjectShelf } from '@/composables/useProjectShelf';
import { projectTitle } from '@/composables/useProjectSwitching';
import { useProjectShelfStore } from '@/store/project-shelf';
import { projectKey, sameProject } from '@shared/project-path';
import { matchesDumpSearch, matchesLogSearch } from '@ui/utils/searchMatchers';
import { newestFirst } from '@/utils/pagedBuckets';
import { SPECIAL_ENVIRONMENTS } from '@/constants';

const IGNORED_ENVS: readonly string[] = SPECIAL_ENVIRONMENTS;

const clone = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));

export function useMcpBridge() {
    const settingsStore = useSettingsStore();
    const logStore = useLogStore();
    const payloadStore = usePayloadStore();
    const currentProjectStore = useCurrentProject();
    const profileStore = useProfileStore();
    const { clearDumps } = useClearAll();
    const shelfStore = useProjectShelfStore();
    const { heldLogs, heldProfiles } = useProjectShelf();

    const enabled = () => !!settingsStore.settings.mcp_enabled;

    const limited = (data: unknown) => ({
        data: clone(toRaw(data as object) ?? []),
        limit: settingsStore.settings.mcp_limit_payload_objects
    });

    const connected = () =>
        shelfStore.rail.map((path) => ({
            project: path.split(/[\\/]/).pop() ?? path,
            path,
            on_screen: path === shelfStore.shown,
            new_items: shelfStore.unseen[path] ?? 0
        }));

    const findProject = (wanted: string) => {
        const projects = connected();
        const byPath = projects.find(({ path }) => sameProject(path, wanted));
        if (byPath) return byPath;
        const name = projectKey(wanted).toLowerCase();
        const named = projects.filter(({ project }) =>
            [project, projectTitle(project)].some((title) => title.toLowerCase() === name)
        );
        return named.length === 1 ? named[0] : undefined;
    };

    const unknownProject = (wanted: string) => ({
        not_found: `No single connected project matches "${wanted}". Connected: ${connected()
            .map(({ path }) => path)
            .join(', ')}`
    });

    const search = (q: string) => {
        const term = q.toLowerCase();
        return [
            ...payloadStore.payload.filter((item) => matchesDumpSearch(item, term)),
            ...Object.values(logStore.all).filter((item) => matchesLogSearch(item, term))
        ];
    };

    const toggleEnv = (env: string, action?: string) =>
        new Promise((resolve) => {
            const projectPath = currentProjectStore.projectInfo?.path;
            if (!projectPath) {
                resolve({ httpStatus: 400, data: { error: 'No active project' } });
                return;
            }

            const timer = setTimeout(() => {
                ipc.off('storage.get-environments.reply', onReply);
                resolve({ httpStatus: 500, data: { error: 'Timeout waiting for environment data' } });
            }, 4000);

            const onReply = (_event, envs) => {
                clearTimeout(timer);
                ipc.off('storage.get-environments.reply', onReply);
                try {
                    const targetEnv = (envs || []).find((item) => item.value === env);
                    if (!targetEnv) {
                        resolve({ httpStatus: 404, data: { error: `Environment ${env} not found` } });
                        return;
                    }

                    let newState: boolean;
                    if (action === 'enable') newState = true;
                    else if (action === 'disable') newState = false;
                    else newState = !targetEnv.selected;

                    if (newState !== targetEnv.selected) {
                        targetEnv.selected = newState;
                        ipc.send('storage.update', {
                            selected: envs.map((item) => ({ value: item.value, selected: item.selected })),
                            path: projectPath
                        });
                        if (!IGNORED_ENVS.includes(env)) {
                            window.dispatchEvent(new CustomEvent('add-screen', { detail: targetEnv }));
                        }
                    }

                    resolve({ data: { status: 'success', env: targetEnv.value, enabled: newState } });
                } catch (error) {
                    resolve({ httpStatus: 500, data: { error: String(error) } });
                }
            };

            ipc.on('storage.get-environments.reply', onReply);
            ipc.send('storage.get-environments', projectPath);
        });

    const answer = async (kind: string, params: Record<string, any>) => {
        if (kind === 'health') return { store_initialized: enabled() };

        if (!enabled()) {
            if (kind.startsWith('action:') || kind === 'project-info') return { disabled: true };
            if (kind === 'profiler' || kind === 'search') return { data: [] };
            return limited([]);
        }

        const wanted = params.project ? String(params.project) : '';
        const project = wanted ? findProject(wanted) : undefined;
        if (wanted && !project) return unknownProject(wanted);
        const held = project && !project.on_screen ? project.path : '';

        switch (kind) {
            case 'logs':
                return limited(newestFirst(Object.values(held ? heldLogs(held) : logStore.all)).reverse());
            case 'dumps':
                return limited(held ? shelfStore.dumpsOn(held) : payloadStore.payload);
            case 'project-info':
                if (project) return { data: { ...project, connected_projects: connected() } };
                if (!currentProjectStore.projectInfo?.path) return { data: null };
                return {
                    data: {
                        ...clone(currentProjectStore.projectInfo),
                        on_screen: true,
                        connected_projects: connected()
                    }
                };
            case 'profiler':
                return { data: clone(held ? heldProfiles(held) : Object.values(profileStore.profiles || {})) };
            case 'search':
                return limited(search(String(params.q || '')));
            case 'action:clear-logs':
                logStore.clear();
                return { data: { status: 'success' } };
            case 'action:clear-dumps':
                clearDumps();
                return { data: { status: 'success' } };
            case 'action:toggle-env':
                return toggleEnv(params.env, params.action);
            default:
                return { disabled: true };
        }
    };

    const onQuery = async (_event, message: { id: string; kind: string; params?: Record<string, any> }) => {
        try {
            const body = await answer(message.kind, message.params || {});
            ipc.send(`mcp.query.reply:${message.id}`, body);
        } catch (error) {
            ipc.send(`mcp.query.reply:${message.id}`, { error: String(error) });
        }
    };

    ipc.on('mcp.query', onQuery);
}
