import fs from 'fs';
import path from 'path';

export const withFileMovedAside = async (file: string, run: () => Promise<void>): Promise<void> => {
    const backup = `${file}.setup-backup`;
    const had = fs.existsSync(file);
    if (had) fs.renameSync(file, backup);

    try {
        await run();
    } catch (e) {
        if (had) fs.renameSync(backup, file);
        throw e;
    }

    if (had) fs.rmSync(backup, { force: true });
};

export const findYamlBackups = (projectPaths: Iterable<string>): string[] => {
    const seen = new Set<string>();
    const matches: string[] = [];

    for (const raw of projectPaths) {
        if (!raw) continue;
        const normalized = path.resolve(raw);
        if (seen.has(normalized)) continue;
        seen.add(normalized);

        if (fs.existsSync(path.join(normalized, 'laradumps.yaml.bak'))) {
            matches.push(normalized);
        }
    }

    return matches;
};

export const restoreYamlBackups = (projectPaths: Iterable<string>): number => {
    let restored = 0;

    for (const projectPath of findYamlBackups(projectPaths)) {
        const yamlFile = path.join(projectPath, 'laradumps.yaml');
        const backupFile = `${yamlFile}.bak`;
        fs.copyFileSync(backupFile, yamlFile);
        fs.unlinkSync(backupFile);
        restored += 1;
    }

    return restored;
};
