import { RETIRED_TYPES, defaultScreen, fromWire } from './dumpTypes.ts';
import type { EnvelopeV5, FrameV5, ProjectV5, UiV5 } from './contract.ts';

// No zod here: the Lens panel bundles this mapping and stays small; items reaching it went through contract.ts or
// come from the same app's Lens store.

const basename = (file: string) => file.split(/[\\/]/).pop() ?? file;

function ideHandle(src: EnvelopeV5['src'], project: ProjectV5) {
    const separator = project.separator ?? '/';
    if (!src) {
        return { path: 'empty', class_name: 'empty', real_path: '', project_path: project.path ?? '', line: '', separator, wsl_config: project.wsl ?? '' };
    }
    return {
        workdir: project.workdir ?? '',
        project_path: project.path ?? '',
        real_path: src.file,
        class_name: basename(src.file),
        line: String(src.line),
        separator,
        wsl_config: project.wsl ?? ''
    };
}

/**
 * One v5 item as the v4 messages the renderer understands. A `patch` (label, color or screen changed after the
 * dump was sent) becomes the v4 update messages that carry the same id.
 */
export function toInternal(item: EnvelopeV5, frame: Pick<FrameV5, 'project' | 'trace' | 'job' | 'ctx'>): Record<string, any>[] {
    const project = frame.project ?? {};
    const ui = item.ui ?? {};

    if (RETIRED_TYPES.includes(item.type)) return [];

    if (item.type === 'patch') {
        const body = (item.body ?? {}) as { ref?: unknown; set?: unknown };
        const ref = typeof body.ref === 'string' ? body.ref : item.id;
        const set = (body.set && typeof body.set === 'object' ? body.set : {}) as UiV5;
        const update = { id: ref, application_path: project.path ?? '' };
        const out: Record<string, any>[] = [];
        if (set.color !== undefined) out.push({ ...update, type: 'color', color: { color: set.color } });
        if (set.label !== undefined) out.push({ ...update, type: 'label', with_label: { label: set.label } });
        if (set.screen !== undefined) {
            out.push({ ...update, type: 'screen', to_screen: { screen_name: set.screen, raise_in: 0, new_window: set.window ?? false } });
        }
        return out;
    }

    if (item.type === 'repeat') {
        const body = (item.body ?? {}) as { fp?: unknown; n?: unknown };
        if (typeof body.fp !== 'string' || body.fp === '') return [];
        const n = typeof body.n === 'number' && Number.isInteger(body.n) && body.n > 0 ? body.n : 1;
        const repeat: Record<string, any> = { id: item.id, type: 'repeat', repeat: { fp: body.fp, n }, request_id: item.trace ?? frame.trace ?? '' };
        if (item.at !== undefined) repeat.sent_at = item.at / 1000;
        return [repeat];
    }

    const job = item.job ?? frame.job ?? null;
    const type = fromWire(item.type, item.body);
    const message: Record<string, any> = {
        id: item.id,
        type,
        [type]: item.body,
        request_id: item.trace ?? frame.trace ?? '',
        related_job: typeof job === 'string' ? { job_id: job, display_name: '' } : job,
        application_path: project.path ?? '',
        auto_invoke_app: ui.raise ?? false,
        ide_handle: ideHandle(item.src, project),
        code_snippet: item.snippet ?? [],
        to_screen: {
            screen_name: ui.screen ?? defaultScreen(type),
            raise_in: 0,
            new_window: ui.window ?? false,
            ...(ui.pinned ? { pinned: true } : {})
        },
        with_label: { label: ui.label ?? '' },
        extra: { context: item.ctx ?? frame.ctx ?? {} }
    };
    if (ui.color) message.color = ui.color;
    if (item.truncated === true || (item.body as { truncated?: unknown } | null)?.truncated === true) message.truncated = true;
    if (item.at !== undefined) message.sent_at = item.at / 1000;
    if (item.fp) message.fp = item.fp;

    return [message];
}

