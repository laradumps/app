import { Payload } from '@ui/types/Payload';
import type { Environment } from '../../main/storage';
import type { InstallStep } from '../../main/project-checks';
import type { WizardStep } from '../../main/xdebug-setup';

interface ScreenWindowPayload {
    screen: string;
    project?: string;
    payload: Payload[];
    logs: any[];
}

/**
 * Channels the renderer listens on (`ipc.on` / `ipc.off`), keyed by the exact
 * channel string used on the wire, mapped to the payload the handler receives.
 */
export interface IpcReceiveEvents {
    // Dump / payload channels
    dump: { content: Payload };
    dump_group: { content: Payload };
    html: { content: Payload };
    mailable: { content: Payload };
    table: { content: Payload };
    http: { content: Payload };
    model: { content: Payload };
    json: { content: Payload };
    query: { content: Payload };
    xdebug: { content: Payload };
    jobs: { content: Payload };
    mail: { content: Payload };
    label: { content: Payload };
    context: { content: Payload };
    log_application: { content: Payload };
    color: { content: Payload };
    screen: { content: Payload };
    json_validate: { content: Payload };
    validate: { content: Payload };
    time_track: { content: Payload };
    pause: { content: Payload };
    trace: { content: Payload };
    brain: { content: Payload };
    profiler: { content: Payload };

    // App / window channels
    'main:app-version.reply': { version: string };
    'app:screen-window-enable': ScreenWindowPayload;
    'app:screen-window-update': Omit<ScreenWindowPayload, 'screen'> | { append: Payload[]; limit: number };
    'screen-window:closed': { screen: string; project: string };

    // Xdebug channels
    'xdebug-connected': void;
    'xdebug-disconnected': void;

    'xdebug:setup-progress': WizardStep[];

    // Onboarding
    'project-install-progress': { step?: InstallStep; state?: 'running' | 'done'; command?: string; log?: string };

    // Storage channels
    'storage.get.reply': Record<string, string>;
    'storage.get-environments.reply': Environment[];
    'storage.get-yaml.reply': Record<string, any>;
    'storage.update-section.reply': { section: string; values: any; data?: Record<string, any>; error?: string };

    // Saved dumps
    'saved-dumps:remove': { id: string };
    'screen-dumps:remove': { id: string };

    // MCP bridge (main process asks the renderer for store data)
    'mcp.query': { id: string; kind: string; params?: Record<string, any> };

    // Tail log channels
    'tail-log:entries': any[];
    'tail-log:reset': void;
    'tail-log:meta': { filePath?: string };
    'tail-log:error': string;
    'tail-log:file-picked': { filePath: string };

    'server.legacy-client': Record<string, never>;
    'server.outdated-package': Record<string, never>;
    'server.rejected': { ip: string };
}

export type IpcReceiveChannel = keyof IpcReceiveEvents;
