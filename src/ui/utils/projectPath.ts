const trimmed = (path: string) => path.replace(/(?<=.)[\\/]$/, '');

/** The app stores a project without the trailing slash PHP may send. */
export const sameProject = (a?: string, b?: string): boolean => !!a && !!b && trimmed(a) === trimmed(b);
