import { IdeHandle } from '@ui/types/IdeHandle';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSettingsStore } from '@ui/stores/settings';

export const localPath = (
    ideHandler: IdeHandle,
    projectPath: string = useCurrentProject().projectInfo?.path ?? ''
): string | undefined => {
    const { project_path, real_path, workdir, base_path } = ideHandler;

    if (!real_path) {
        return undefined;
    }

    const path = project_path + real_path.replace(workdir, '').replace(project_path, '');

    return base_path ? path.replace(base_path, projectPath) : path;
};

export const generateLink = (ideHandler: IdeHandle): string | undefined => {
    const settingsStore = useSettingsStore();
    const currentProjectStore = useCurrentProject();

    const ide_handler = settingsStore.settings.ide_handler
        ? settingsStore.settings.ide_handler
        : 'phpstorm://open?file={filepath}&line={line}';

    const { wsl_config, line } = ideHandler;
    const linkPath = localPath(ideHandler, currentProjectStore.projectInfo?.path ?? '');

    if (!linkPath) {
        return undefined;
    }

    let link = ide_handler.replace('{filepath}', linkPath).replace('{line}', line);

    if (ide_handler.includes('wsl_config') && wsl_config) {
        link = link.replace('{wsl_config}', wsl_config);
    }

    return link;
};
