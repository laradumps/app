import { z } from 'zod';
import { toInternal } from './contract-map.ts';
import { BETA_TYPE_NAMES } from './dumpTypes.ts';

// Wire contract v5 between the clients (laradumps-core, laradumps, laradumps-js) and the app.
// The renderer still works on the v4 payload shape; `toInternal` (contract-map.ts) is the one place that maps v5 to it.

export const CONTRACT_VERSION = 5;
export const MAX_ITEMS = 500;

const text = (max: number) => z.string().max(max);
const clipped = (max: number) => z.string().transform((value) => value.slice(0, max));

export const Project = z
    .object({
        name: text(200).optional(),
        path: text(1024).optional(),
        workdir: text(1024).optional(),
        wsl: text(200).nullable().optional(),
        separator: z.enum(['/', '\\']).optional(),
        php: text(40).optional(),
        framework: text(80).optional()
    })
    .partial();

export const Source = z.object({
    file: text(2048),
    line: z.number().int().nonnegative(),
    fn: text(400).optional()
});

export const Ui = z
    .object({
        screen: clipped(120),
        label: clipped(400),
        color: clipped(40),
        raise: z.boolean(),
        window: z.boolean(),
        pinned: z.boolean()
    })
    .partial();

export const Envelope = z.object({
    id: z.string().min(1).max(64),
    type: z.string().regex(/^[a-z][a-z0-9_.-]{0,40}$/),
    /** Epoch milliseconds on the client. */
    at: z.number().nonnegative().optional(),
    /** One id per HTTP request, job or command: the same id Lens uses. */
    trace: text(64).optional(),
    /** The job the item ran in: the Laravel package sends {job_id, display_name}; a bare id is accepted too. */
    job: z.union([text(64), z.object({ job_id: text(64), display_name: text(255) })]).nullable().optional(),
    src: Source.optional(),
    ui: Ui.optional(),
    ctx: z.record(z.string(), z.unknown()).optional(),
    truncated: z.boolean().optional(),
    fp: text(64).optional(),
    /** Code around `src`, only where the app cannot read the file itself (remote servers, jobs, logs). */
    snippet: z.array(z.unknown()).optional(),
    body: z.unknown()
});

export const Frame = z.object({
    v: z.literal(CONTRACT_VERSION),
    client: text(80),
    project: Project.default({}),
    /** Sent once here when every item shares it (one buffered request); an item's own value wins. */
    trace: Envelope.shape.trace,
    job: Envelope.shape.job,
    ctx: Envelope.shape.ctx,
    items: z.array(z.unknown()).max(MAX_ITEMS)
});

export type ProjectV5 = z.infer<typeof Project>;
export type EnvelopeV5 = z.infer<typeof Envelope>;
export type FrameV5 = z.infer<typeof Frame>;
export type UiV5 = z.infer<typeof Ui>;

export type ItemError = { index: number; path: string; message: string };

/** Valid items of a frame plus one error per invalid item: one bad dump never drops the others. */
export function readFrame(value: unknown): { frame: FrameV5 | null; items: EnvelopeV5[]; errors: ItemError[] } {
    const parsed = Frame.safeParse(value);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { frame: null, items: [], errors: [{ index: -1, path: issue.path.join('.'), message: issue.message }] };
    }

    const items: EnvelopeV5[] = [];
    const errors: ItemError[] = [];
    parsed.data.items.forEach((raw, index) => {
        const item = Envelope.safeParse(raw);
        // contract-map.ts trusts a patch's `set`, so it is checked here.
        const set = item.success && item.data.type === 'patch' ? Ui.safeParse((item.data.body as { set?: unknown } | null)?.set ?? {}) : null;
        if (!item.success) errors.push({ index, path: item.error.issues[0].path.join('.'), message: item.error.issues[0].message });
        else if (BETA_TYPE_NAMES.includes(item.data.type)) errors.push({ index, path: 'type', message: OUTDATED_PACKAGE });
        else if (set && !set.success) errors.push({ index, path: `body.set.${set.error.issues[0].path.join('.')}`, message: set.error.issues[0].message });
        else if (set) items.push({ ...item.data, body: { ...(item.data.body as object), set: set.data } });
        else items.push(item.data);
    });

    return { frame: parsed.data, items, errors };
}

export const isFrame = (value: unknown): boolean =>
    !!value && typeof value === 'object' && (value as { v?: unknown }).v === CONTRACT_VERSION;

export const OUTDATED_PACKAGE = 'renamed in a later LaraDumps 5 beta: update the LaraDumps package';

/** Fires `outdated` when a frame carries a type name from an earlier beta, so the app can tell the user. */
export const contractEvents = new EventTarget();

/** A whole frame as v4 messages, plus the per-item errors to send back to the client. */
export function frameToInternal(value: unknown): { messages: Record<string, any>[]; errors: ItemError[] } {
    const { frame, items, errors } = readFrame(value);
    if (errors.some((error) => error.message === OUTDATED_PACKAGE)) contractEvents.dispatchEvent(new Event('outdated'));
    if (!frame) return { messages: [], errors };
    return { messages: items.flatMap((item) => toInternal(item, frame)), errors };
}

export { toInternal };
