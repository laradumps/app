import fs from 'fs';
import path from 'path';

export const FAVICON_CANDIDATES = ['favicon.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'favicon.ico'];
export type ProjectFallbackKind = 'laravel' | 'composer' | 'default';

export const findProjectFavicon = (projectPath: string): { file: string; key: string } | null => {
    for (const name of FAVICON_CANDIDATES) {
        const file = path.join(projectPath, 'public', name);
        try {
            const stat = fs.statSync(file);
            if (stat.isFile() && stat.size > 0) return { file, key: `${file}:${stat.mtimeMs}:${stat.size}` };
        } catch {
            continue;
        }
    }
    return null;
};

export const projectFallbackKind = (
    projectPath: string,
    exists: (target: string) => boolean = fs.existsSync
): ProjectFallbackKind => {
    if (exists(path.join(projectPath, 'artisan'))) return 'laravel';
    if (exists(path.join(projectPath, 'composer.json'))) return 'composer';
    return 'default';
};
