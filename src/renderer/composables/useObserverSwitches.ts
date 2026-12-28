import { useCurrentProject } from '@ui/stores/current-project';
import { SPECIAL_ENVIRONMENTS_LIST } from '@/constants';

export function useObserverSwitches() {
    const currentProject = useCurrentProject();

    const save = (section: string, values: Record<string, boolean>) => {
        const path = currentProject.projectInfo?.path;
        if (path) window.ipcRenderer.send('storage.update-section', { path, section, values });
        return path;
    };

    const setEnvironment = (env: (typeof SPECIAL_ENVIRONMENTS_LIST)[number], on: boolean) => {
        const path = save(env.section, { [env.value]: on });
        if (path) window.ipcRenderer.send('storage.get-environments', path);
    };

    const setObserver = (name: string, on: boolean) => {
        const path = save('app.observers', { [name]: on });
        if (path) window.ipcRenderer.send('storage.get-environments', path);
    };

    const setLens = (enabled: boolean) => save('lens', { enabled });

    return { setEnvironment, setObserver, setLens };
}
