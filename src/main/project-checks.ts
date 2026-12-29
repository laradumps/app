import fs from 'fs';
import path from 'path';
import * as yaml from 'js-yaml';
import { supportsApp } from '../shared/install-command.ts';

export type ProjectKind = 'laravel' | 'php';

export type InstallStep = 'package' | 'config';

export type InstallReason = 'composer_missing' | 'failed';

export type Runner = 'ddev' | 'sail' | 'php' | 'binary';

export interface ProjectInspection {
    path: string;
    name: string;
    valid: boolean;
    kind: ProjectKind;
    installed: boolean;
    outdated: boolean;
    hasConfig: boolean;
    ddev: boolean;
}

const isLaraDumpsAlreadyInstalled = (projectPath: string): boolean => {
    try {
        const composerJson = JSON.parse(fs.readFileSync(path.join(projectPath, 'composer.json'), 'utf8'));
        const deps = { ...(composerJson.require || {}), ...(composerJson['require-dev'] || {}) };
        const declared = 'laradumps/laradumps-core' in deps || 'laradumps/laradumps' in deps;
        if (!declared) return false;

        return (
            fs.existsSync(path.join(projectPath, 'vendor', 'laradumps', 'laradumps-core')) ||
            fs.existsSync(path.join(projectPath, 'vendor', 'laradumps', 'laradumps'))
        );
    } catch (_e) {
        return false;
    }
};

const hasOutdatedPackage = (projectPath: string): boolean => {
    try {
        const file = path.join(projectPath, 'vendor', 'composer', 'installed.json');
        const { packages } = JSON.parse(fs.readFileSync(file, 'utf8')) as {
            packages: { name: string; version: string; dist?: { type?: string } }[];
        };
        const core = packages.find(({ name }) => name === 'laradumps/laradumps-core');
        return core?.dist?.type !== 'path' && !supportsApp(core?.version);
    } catch (_e) {
        return false;
    }
};

export const missesConfig = (projectPath: string): boolean =>
    !fs.existsSync(path.join(projectPath, 'laradumps.yaml')) &&
    (fs.existsSync(path.join(projectPath, 'composer.json')) || !fs.existsSync(projectPath));

export const inspectProject = (projectPath: string): ProjectInspection => ({
    path: projectPath,
    name: path.basename(projectPath),
    valid: fs.existsSync(path.join(projectPath, 'composer.json')),
    kind: fs.existsSync(path.join(projectPath, 'artisan')) ? 'laravel' : 'php',
    installed: isLaraDumpsAlreadyInstalled(projectPath),
    outdated: hasOutdatedPackage(projectPath),
    hasConfig: fs.existsSync(path.join(projectPath, 'laradumps.yaml')),
    ddev: fs.existsSync(path.join(projectPath, '.ddev'))
});

const COMPOSE_FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];

export type Runtime = 'ddev' | 'sail' | 'docker' | 'wsl' | 'local';

const projectSection = (projectPath: string): { workdir?: unknown; wsl?: unknown } => {
    try {
        const file = fs.readFileSync(path.join(projectPath, 'laradumps.yaml'), 'utf8');
        return (yaml.load(file) as { project?: object } | null)?.project ?? {};
    } catch {
        return {};
    }
};

export const projectRuntime = (projectPath: unknown): Runtime | null => {
    if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath) || !fs.existsSync(projectPath)) return null;
    const has = (name: string) => fs.existsSync(path.join(projectPath, name));
    const composes = COMPOSE_FILES.some(has);
    const { workdir, wsl } = projectSection(projectPath);

    if (has('.ddev')) return 'ddev';
    if (workdir) return composes && has('vendor/bin/sail') ? 'sail' : 'docker';
    if (wsl) return 'wsl';
    return composes ? null : 'local';
};

const COMMAND_MISSING = /command not found|not recognized as an internal|composer(\.bat)?: not found/i;

export const isCommandMissing = (error: unknown): boolean =>
    (error as { code?: unknown })?.code === 127 || COMMAND_MISSING.test((error as Error)?.message ?? '');

export const failureDetail = (error: unknown): string =>
    ((error as Error)?.message ?? String(error))
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(-4)
        .join('\n')
        .slice(0, 600);
