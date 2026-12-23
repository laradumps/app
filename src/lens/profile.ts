import { entryBarColor, entryLabel, isAppBoundary, slowThresholdMs, typeLabels } from '../shared/profile.ts';

export type ProfileEntry = {
    id: string;
    type: string;
    name: string;
    start_ms: number;
    duration_ms: number | null;
    self_duration_ms?: number | null;
    parent_id: string | null;
    metadata?: Record<string, unknown> | null;
    origin?: { class: string | null; method: string | null; file: string | null; line: number | null } | null;
};

export type LensProfile = {
    label: string;
    total_duration_ms: number;
    wall_duration_ms?: number;
    overhead_ms?: number;
    entries: ProfileEntry[];
    summary?: { by_type?: Record<string, { count: number; total_duration_ms: number }> };
};

export type ProfileRow = {
    entry: ProfileEntry;
    depth: number;
    left: number;
    width: number;
    color: string;
    label: string;
    slow: boolean;
    children: number;
};

export type ProfileType = { type: string; label: string; count: number; ms: number };

export type RowOptions = { hidden?: Set<string>; collapsed?: Set<string>; query?: string };

export function profileOf(payloads: { type?: string; body?: unknown }[] | undefined | null): LensProfile | null {
    for (let i = (payloads?.length ?? 0) - 1; i >= 0; i--) {
        const payload = payloads![i];
        const body = payload.body as LensProfile | undefined;
        if (payload.type === 'profiler' && Array.isArray(body?.entries)) return body;
    }
    return null;
}

export function profileTypes(profile: LensProfile): ProfileType[] {
    const byType: Record<string, { count: number; ms: number }> = {};
    for (const entry of profile.entries) {
        const slot = (byType[entry.type] ??= { count: 0, ms: 0 });
        slot.count++;
        slot.ms += entry.self_duration_ms ?? 0;
    }
    for (const [type, value] of Object.entries(profile.summary?.by_type ?? {})) {
        byType[type] = { count: value.count, ms: value.total_duration_ms };
    }
    const order = Object.keys(typeLabels);
    return Object.entries(byType)
        .map(([type, value]) => ({ type, label: typeLabels[type] ?? type, count: value.count, ms: value.ms }))
        .sort((a, b) => (order.indexOf(a.type) + 1 || 99) - (order.indexOf(b.type) + 1 || 99));
}

export function profileRows(profile: LensProfile, options: RowOptions = {}): ProfileRow[] {
    const total = profile.total_duration_ms > 0 ? profile.total_duration_ms : 1;
    const slowMs = slowThresholdMs(profile.total_duration_ms);
    const ids = new Set(profile.entries.map((entry) => entry.id));
    const children = new Map<string | null, ProfileEntry[]>();
    for (const entry of profile.entries) {
        const parent = entry.parent_id !== null && ids.has(entry.parent_id) ? entry.parent_id : null;
        const list = children.get(parent) ?? [];
        list.push(entry);
        children.set(parent, list);
    }
    for (const list of children.values()) list.sort((a, b) => a.start_ms - b.start_ms);

    const query = (options.query ?? '').trim().toLowerCase();
    const rows: ProfileRow[] = [];
    const visit = (parent: string | null, depth: number) => {
        for (const entry of children.get(parent) ?? []) {
            const hidden = options.hidden?.has(entry.type) ?? false;
            const label = entryLabel(entry);
            const matches = query === '' || label.toLowerCase().includes(query) || entry.type.includes(query);
            if (!hidden && matches) {
                const start = Math.min(100, Math.max(0, (entry.start_ms / total) * 100));
                const duration = entry.duration_ms ?? 0;
                rows.push({
                    entry,
                    depth: query === '' ? depth : 0,
                    left: start,
                    width: Math.min(
                        100 - start,
                        Math.max(entry.duration_ms === null ? 1.5 : 0.4, (duration / total) * 100)
                    ),
                    color: entryBarColor(entry),
                    label,
                    slow: !isAppBoundary(entry) && duration >= slowMs,
                    children: children.get(entry.id)?.length ?? 0
                });
            }
            if (query !== '' || !options.collapsed?.has(entry.id)) visit(entry.id, hidden ? depth : depth + 1);
        }
    };
    visit(null, 0);
    return rows;
}
