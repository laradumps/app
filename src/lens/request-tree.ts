export interface RequestRecord {
    id: string;
    kind:
        | 'page'
        | 'redirect'
        | 'livewire'
        | 'inertia'
        | 'ajax'
        | 'fetch'
        | 'api'
        | 'asset'
        | 'job'
        | 'command'
        | 'schedule'
        | 'test'
        | 'limit';
    method: string;
    path: string;
    route: string | null;
    status: number;
    duration_ms: number;
    memory?: number;
    started_at: number;
    payloads?: any[];
    dropped: number;
    exception?: string;
    parent?: string;
    summary?: {
        counts?: Partial<Record<string, number>>;
        n_plus_one?: number;
        failed?: number;
        query_ms?: number;
        overflow?: Partial<Record<string, number>>;
        overflow_query_ms?: number;
        overflow_shapes?: { sql: string; count: number; ms: number }[];
        limit?: number;
    };
    timeline?: { label: string; start: number; ms: number }[];
    route_uri?: string | null;
    action?: string | null;
    git?: { branch: string | null; commit: string | null } | null;
    cold?: boolean;
    lens_ms?: number;
    debug_tools?: { id: string; name: string; queries: number; ms: number; off?: boolean }[];
    auth?: { id: string | number | null; label: string; guard: string | null } | null;
    flags?: { name: string; value: unknown; simulated: boolean }[];
}
