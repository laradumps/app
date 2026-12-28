import { defineStore } from 'pinia';
import { projectKey } from '@shared/project-path';

export interface Project {
    path: string;
    project: string;
}

const clean = (project: Project): Project => project && { ...project, path: projectKey(project.path) };

export const useCurrentProject = defineStore('currentProject', {
    state: () => ({
        projectInfo: clean(JSON.parse(localStorage.getItem('selectedProject') || 'null'))
    }),
    actions: {
        set(value: Project) {
            this.projectInfo = clean(value);
            localStorage.setItem('selectedProject', JSON.stringify(this.projectInfo));
        },
        remove() {
            localStorage.removeItem('selectedProject');
            this.projectInfo = { path: '', project: '' };
        }
    }
});
