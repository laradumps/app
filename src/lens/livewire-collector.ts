export type LivewireEntry = {
    id: string;
    name: string;
    request: string | null;
    mount: boolean;
    at: number;
    ms: number;
    calls: { method: string; params: unknown[] }[];
    updates: Record<string, unknown>;
    changes: Record<string, [unknown, unknown]>;
    state: Record<string, unknown> | null;
    errors: Record<string, string[]>;
    dispatches: { name: string; params?: unknown }[];
    size: number;
};

const MAX_ENTRIES = 200;
const MAX_STATE_BYTES = 100_000;

export const unwrap = (value: any): any => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        if (
            value.length === 2 &&
            value[1] &&
            typeof value[1] === 'object' &&
            !Array.isArray(value[1]) &&
            's' in value[1]
        ) {
            const [inner, meta] = value;
            if (inner === null && meta.class) {
                const key = meta.key ?? (meta.keys ? [].concat(meta.keys).join(',') : null);
                return `${meta.modelClass ?? meta.class}${key !== null && key !== undefined ? `#${key}` : ''}`;
            }
            return unwrap(inner);
        }
        return value.map(unwrap);
    }
    const out: Record<string, unknown> = {};
    for (const key in value) out[key] = unwrap(value[key]);
    return out;
};

const parse = (value: unknown): any => {
    if (typeof value !== 'string') return value ?? null;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
};

export const diff = (before: Record<string, unknown>, after: Record<string, unknown>) => {
    const changes: Record<string, [unknown, unknown]> = {};
    for (const key in after) {
        const old = before[key];
        if (old !== after[key] && JSON.stringify(old) !== JSON.stringify(after[key]))
            changes[key] = [old ?? null, after[key]];
    }
    return changes;
};

export function collectLivewire(
    livewire: any,
    emit: (entry: LivewireEntry) => void,
    pageRequest: () => string | null = () => null
): LivewireEntry[] {
    const entries: LivewireEntry[] = [];
    const requestOf = new Map<string, { id: string | null }>();

    livewire.hook('request', ({ payload, respond }: any) => {
        const holder = { id: null as string | null };
        for (const component of parse(payload)?.components ?? []) {
            const id = parse(component?.snapshot)?.memo?.id;
            if (id) requestOf.set(id, holder);
        }
        respond?.(({ response }: any) => {
            try {
                holder.id = response?.headers?.get?.('X-LaraDumps-Request') ?? null;
            } catch {}
        });
    });

    const record = (
        component: any,
        commit: any,
        snapshot: unknown,
        effects: any,
        started: number,
        mountRequest?: string | null
    ) => {
        const parsed = parse(snapshot);
        if (!parsed) return;
        const after = unwrap(parsed.data ?? {});
        const size = typeof snapshot === 'string' ? snapshot.length : JSON.stringify(snapshot).length;
        const entry: LivewireEntry = {
            id: String(component?.id ?? parsed.memo?.id ?? ''),
            name: String(component?.name ?? parsed.memo?.name ?? ''),
            request: mountRequest !== undefined ? mountRequest : (requestOf.get(component?.id)?.id ?? null),
            mount: mountRequest !== undefined,
            at: Date.now(),
            ms: Math.round((performance.now() - started) * 100) / 100,
            calls: (commit?.calls ?? []).map((call: any) => ({ method: call.method ?? '', params: call.params ?? [] })),
            updates: commit?.updates ?? {},
            changes: commit ? diff(unwrap(parse(commit.snapshot)?.data ?? {}), after) : {},
            state: size <= MAX_STATE_BYTES ? after : null,
            errors: parsed.memo?.errors ?? {},
            dispatches: effects?.dispatches ?? [],
            size
        };
        requestOf.delete(entry.id);
        entries.push(entry);
        if (entries.length > MAX_ENTRIES) entries.shift();
        emit(entry);
    };

    const mounted = new Set<string>();
    const mount = (component: any) => {
        if (!component?.id || mounted.has(component.id)) return;
        mounted.add(component.id);
        record(
            component,
            null,
            component.snapshotEncoded ?? component.snapshot,
            null,
            performance.now(),
            pageRequest()
        );
    };
    livewire.hook('component.init', ({ component }: any) => mount(component));
    for (const component of livewire.all?.() ?? []) mount(component);

    livewire.interceptMessage?.(({ message, onSuccess }: any) => {
        const started = performance.now();
        onSuccess(({ payload }: any) =>
            record(message.component, message.payload, payload?.snapshot, payload?.effects, started)
        );
    });

    return entries;
}
