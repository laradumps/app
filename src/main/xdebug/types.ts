export type XdebugEnvKind = 'herd' | 'docker' | 'wsl' | 'local';

export type XdebugDetectStatus = 'ready' | 'needs_config' | 'not_installed' | 'no_php';

export interface XdebugEnvironmentInfo {
    kind: XdebugEnvKind;
    label: string;
    phpBin: string;
    phpBinaryPath?: string | null;
    phpVersion: string;
    installed: boolean;
    xdebugVersion: string | null;
    mode: string;
    envXdebugMode?: string;
    envXdebugConfig?: string;
    envPhpIdeConfig?: string;
    ideKey?: string;
    containerWorkdir?: string | null;
    phpStormServerName?: string;
    clientHost: string;
    clientPort: number;
    discoverClientHost?: boolean;
    startWithRequest: string;
    loadedIni: string | null;
    scanDir: string | null;
    fpmScanDir?: string | null;
    dockerService?: string;
    dockerStopped?: boolean;
    dockerEnvKeys?: { modeKey: string; configKey?: string; ideConfigKey?: string } | null;
    wslDistro?: string;
    status: XdebugDetectStatus;
    issues: string[];
    expectedClientHost: string;
    expectedClientPort: number;
    projectPath: string;
    os: NodeJS.Platform;
}

export type WizardStepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface WizardStep {
    id: string;
    label: string;
    status: WizardStepStatus;
    detail?: string;
}

export interface XdebugCommandResult {
    ok: boolean;
    stdout: string;
    stderr: string;
}

export interface XdebugRuntime {
    platform: NodeJS.Platform;
    arch: string;
    homedir: () => string;
    existsSync: (filePath: string) => boolean;
    readFileSync: (filePath: string, encoding: BufferEncoding) => string;
    writeFileSync: (filePath: string, data: string, encoding: BufferEncoding) => void;
    readdirSync: (dirPath: string) => string[];
    runCmd: (bin: string, args: string[], opts?: { cwd?: string; timeout?: number }) => Promise<XdebugCommandResult>;
    sleep: (ms: number) => Promise<void>;
}

export interface XdebugSetupResult {
    ok: boolean;
    steps: WizardStep[];
    error?: string;
    logs: string;
    info: XdebugEnvironmentInfo;
    aiPrompt: string;
}

export type XdebugInstallStrategy =
    | 'skip'
    | 'docker'
    | 'wsl'
    | 'macos-herd'
    | 'macos-pecl-brew'
    | 'windows-dll'
    | 'linux-pkg'
    | 'pecl';

export type XdebugRestartStrategy = 'none' | 'docker' | 'herd' | 'wsl-fpm' | 'linux-fpm';

export interface XdebugPlannedAction {
    kind: 'install' | 'write-ini' | 'update-env' | 'update-yaml' | 'restart';
    target: string;
    description: string;
}

export interface XdebugSetupPlan {
    installStrategy: XdebugInstallStrategy;
    restartStrategy: XdebugRestartStrategy;
    expectedPort: number;
    targetFiles: string[];
    actions: XdebugPlannedAction[];
}
