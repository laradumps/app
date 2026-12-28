export const REPEAT_TYPES = ['dump', 'json', 'table', 'model', 'log_application', 'trace'];

const MAX_KNOWN = 500;

const hash = (text: string): string => {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
};

export function localFingerprint(message: Record<string, any>): string | undefined {
    const type = message.type;
    if (!REPEAT_TYPES.includes(type)) return undefined;

    const body = message[type];
    const key =
        type === 'log_application'
            ? [body?.level, body?.message, body?.exception?.class, body?.exception?.file, body?.exception?.line]
            : body;
    const where = message.ide_handle ? `${message.ide_handle.real_path}:${message.ide_handle.line}` : '';
    const text = JSON.stringify([
        message.application_path,
        type,
        where,
        message.with_label?.label,
        message.color,
        message.to_screen?.screen_name,
        key,
        type === 'log_application' ? null : message.code_snippet
    ]);

    return text === undefined ? undefined : `l${hash(text.replace(/sf-dump-\d+|#\d+/g, ''))}`;
}

export class RepeatMemory {
    private known = new Map<string, Record<string, any>>();
    private max: number;

    constructor(max = MAX_KNOWN) {
        this.max = max;
    }

    remember(message: Record<string, any>): void {
        const fp = message.fp;
        if (typeof fp !== 'string') return;
        this.known.delete(fp);
        this.known.set(fp, message);
        if (this.known.size > this.max) this.known.delete(this.known.keys().next().value as string);
    }

    resolve(message: Record<string, any>): Record<string, any> | null {
        const repeat = message.repeat as { fp: string; n: number };
        const base = this.known.get(repeat.fp);
        if (!base) return null;

        const full: Record<string, any> = { ...base, id: message.id, repeat_n: repeat.n };
        if (message.sent_at !== undefined) full.sent_at = message.sent_at;
        if (message.request_id) full.request_id = message.request_id;
        delete full.date_time;
        return full;
    }

    forget(): void {
        this.known.clear();
    }
}
