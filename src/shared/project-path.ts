export const projectKey = (path?: string): string => (path ? path.replace(/(?<=.)[\\/]$/, '') : '');

export const sameProject = (a?: string, b?: string): boolean => !!a && !!b && projectKey(a) === projectKey(b);

export const screenWindowKey = (screen: string, project?: string): string => `${projectKey(project)}\n${screen}`;
