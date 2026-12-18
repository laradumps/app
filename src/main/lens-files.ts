import fs from 'node:fs';
import path from 'node:path';
import { LENS_BACKEND_FILE, LENS_DIR, LENS_PAGE_FILE, parseLensLines, type LensRecord } from '../shared/lens-mcp.ts';

/** The package caps a page at 2 MB and backend.jsonl at 8 MB; anything bigger is not a Lens file. */
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_FILES = 200;

export type LensStoreRead = { dir: string; exists: boolean; records: LensRecord[] };

export const lensDirectory = (projectPath: string): string => path.join(projectPath, ...LENS_DIR);

/**
 * Every Lens record of a project, read from its store on disk. `projectPath` is the host path of the project
 * (laradumps.yaml's folder), so this also works when the app runs in Docker: the store is a bind-mounted folder.
 * Only page files and backend.jsonl are read; job files and anything else in the folder are skipped.
 */
export function readLensStore(projectPath: string): LensStoreRead {
    const dir = lensDirectory(projectPath);
    let names: string[];
    try {
        names = fs.readdirSync(dir);
    } catch {
        return { dir, exists: false, records: [] };
    }

    const files = names
        .filter((name) => LENS_PAGE_FILE.test(name) || name === LENS_BACKEND_FILE)
        .map((name) => {
            const file = path.join(dir, name);
            try {
                const stat = fs.lstatSync(file);
                return stat.isFile() && stat.size <= MAX_FILE_BYTES ? { name, file, mtime: stat.mtimeMs } : null;
            } catch {
                return null;
            }
        })
        .filter((entry): entry is { name: string; file: string; mtime: number } => entry !== null)
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, MAX_FILES);

    const records: LensRecord[] = [];
    for (const { name, file } of files) {
        try {
            records.push(...parseLensLines(fs.readFileSync(file, 'utf8'), name.replace(/\.jsonl$/, '')));
        } catch {
            // removed by the package's cleanup between readdir and read
        }
    }

    return { dir, exists: true, records };
}
