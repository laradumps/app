export type {
    WizardStep,
    WizardStepStatus,
    XdebugCommandResult,
    XdebugDetectStatus,
    XdebugEnvironmentInfo,
    XdebugEnvKind,
    XdebugInstallStrategy,
    XdebugPlannedAction,
    XdebugRestartStrategy,
    XdebugRuntime,
    XdebugSetupPlan,
    XdebugSetupResult
} from './xdebug/types.ts';
export {
    buildCopyToAiPrompt,
    buildXdebugIniBlock,
    detectComposeXdebugEnvKeys,
    detectPhpStormServerName,
    envWithXdebugMode,
    evaluateXdebugStatus,
    parsePhpProbeOutput,
    rankDockerPhpServices,
    upsertEnvVars,
    upsertManagedIniBlock
} from './xdebug/ini.ts';
export { setDockerXdebugMode } from './xdebug/docker.ts';
export { findWindowsXdebugDll, normalizeWslDistro } from './xdebug/windows.ts';
export { applyXdebugSetup, detectXdebugEnvironment, planXdebugSetup, runXdebugAutoSetup, verifyXdebugSetup } from './xdebug/stages.ts';
