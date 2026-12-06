<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Payload } from '@ui/types/Payload';
import type { IdeHandle } from '@ui/types/IdeHandle';
import { generateLink } from '@ui/utils/ideHandler';
import { slowQueryMs, suggestRelation } from '../query-stats';

const props = defineProps<{
    items: Payload[];
    overflow?: { count: number; ms: number };
    explainUrl?: (requestId: string, payloadId: string) => string;
}>();

type Token = { t: string; c: string };
type ExplainNode = { table_name?: string; access_type?: string; key?: string; rows_examined_per_scan?: number };

const KEYWORDS = new Set(
    'select from where and or in is null not as exists count update set limit inner left right outer join on order by group having distinct offset insert into values delete asc desc like between case when then else end union all sum max min avg begin commit rollback transaction'.split(
        ' '
    )
);

const tokenize = (sql: string): Token[] => {
    const out: Token[] = [];
    const re = /(`[^`]*`|"[^"]*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b|[A-Za-z_]+|\s+|.)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sql)) !== null) {
        const t = m[0];
        let c = '';
        if (t[0] === "'") c = 'text-(--lens-sql-str)';
        else if (/^\d/.test(t)) c = 'text-(--lens-sql-num)';
        else if (KEYWORDS.has(t.toLowerCase())) c = 'text-(--lens-sql-kw)';
        out.push({ t, c });
    }
    return out;
};

const formatTime = (ms: number | null) => {
    if (ms === null) return '';
    if (ms < 1) return `${Math.round(ms * 1000)}μs`;
    if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
    return `${ms.toFixed(2)}ms`;
};
const isSlow = (ms: number | null) => ms !== null && ms >= slowQueryMs.value;
const timeColor = (ms: number | null) => (ms === null ? 'text-muted' : isSlow(ms) ? 'text-error' : ms > 5 ? 'text-(--lens-warn)' : 'text-muted');

const relative = (file: string, handle?: IdeHandle) => {
    for (const root of [handle?.workdir, handle?.project_path]) {
        if (root && file.startsWith(root)) return file.slice(root.length).replace(/^[\\/]+/, '');
    }
    return file;
};

const explainOf = (nodes: unknown) => {
    const list = (Array.isArray(nodes) ? nodes : []) as ExplainNode[];
    return list.map((n) =>
        [n.table_name, `type: ${n.access_type ?? '?'}`, `key: ${n.key || 'none'}`, n.rows_examined_per_scan !== undefined ? `rows: ${n.rows_examined_per_scan}` : '']
            .filter(Boolean)
            .join(' · ')
    );
};

const rows = computed(() => {
    const shapes = new Map<string, { sqls: Set<string>; runs: number }>();
    const identical = new Map<string, number>();
    const identicalKey = (item: Payload) =>
        `${item.request_id ?? ''}\0${item.queries.query.connectionName ?? ''}\0${item.queries.query.sql ?? ''}`;
    const shapeKey = (item: Payload) =>
        `${item.queries.query.connectionName ?? ''}\0${item.queries.query.pattern}\0${item.ide_handle?.real_path ?? ''}:${item.ide_handle?.line ?? ''}`;
    for (const item of props.items) {
        identical.set(identicalKey(item), (identical.get(identicalKey(item)) ?? 0) + 1);
        if (!item.queries.query.pattern) continue;
        const shape = shapes.get(shapeKey(item)) ?? { sqls: new Set<string>(), runs: 0 };
        shape.sqls.add(item.queries.query.sql);
        shape.runs++;
        shapes.set(shapeKey(item), shape);
    }

    return props.items.map((item, i) => {
        const q = item.queries;
        const handle = item.ide_handle;
        const shape = q.query.pattern ? shapes.get(shapeKey(item)) : undefined;
        const ms = q.query.time === null || q.query.time === undefined ? null : Number(q.query.time);
        return {
            id: item.id,
            requestId: String(item.request_id ?? ''),
            n: i + 1,
            sql: String(q.query.sql ?? ''),
            pattern: String(q.query.pattern ?? q.query.sql ?? ''),
            parts: tokenize(String(q.query.sql ?? '')),
            ms,
            failed: q.failed === true,
            error: q.error ?? '',
            connection: q.query.connectionName ?? q.connectionName ?? '',
            file: handle?.class_name && handle.class_name !== 'empty' ? `${handle.class_name}:${handle.line}` : '',
            nPlusOne: shape && shape.sqls.size > 1 ? shape.runs : 0,
            nPlusOneHint: shape && shape.sqls.size > 1 ? suggestRelation(String(q.query.sql ?? '')) : null,
            duplicate: (identical.get(identicalKey(item)) ?? 0) > 1 ? (identical.get(identicalKey(item)) ?? 0) : 0,
            slow: isSlow(ms),
            trace: (q.trace?.length ? q.trace : handle?.real_path ? [{ file: handle.real_path, line: Number(handle.line) }] : []).map((frame) => ({
                label: `${relative(frame.file, handle)}:${frame.line}`,
                href: handle ? generateLink({ ...handle, real_path: frame.file, line: String(frame.line) }) : undefined
            })),
            explain: explainOf(q.explain_nodes)
        };
    });
});

const filter = ref('');
const sort = ref<'order' | 'duration'>('order');
const shown = computed(() => {
    const term = filter.value.trim().toLowerCase();
    const list = term ? rows.value.filter((r) => r.sql.toLowerCase().includes(term)) : [...rows.value];
    return sort.value === 'duration' ? list.sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0)) : list;
});

const hidden = computed(() => props.overflow?.count ?? 0);
const total = computed(() => rows.value.reduce((sum, r) => sum + (r.ms ?? 0), 0) + (props.overflow?.ms ?? 0));

type Explained = { status: 'loading' } | { status: 'ready'; rows: Record<string, unknown>[] } | { status: 'failed'; error: string };
const explained = ref<Record<string, Explained>>({});
const explainRow = (row: Record<string, unknown>) =>
    Object.entries(row)
        .filter(([, value]) => value !== null && value !== '')
        .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
        .join(' · ');
const runExplain = async (q: { id: string; requestId: string }) => {
    if (!props.explainUrl) return;
    explained.value[q.id] = { status: 'loading' };
    try {
        const response = await fetch(props.explainUrl(q.requestId, q.id), { headers: { Accept: 'application/json' } });
        const data = await response.json().catch(() => ({}));
        explained.value[q.id] = response.ok
            ? { status: 'ready', rows: Array.isArray(data.rows) ? data.rows : [] }
            : { status: 'failed', error: String(data.error ?? `HTTP ${response.status}`) };
    } catch {
        explained.value[q.id] = { status: 'failed', error: 'Could not reach the app.' };
    }
};
const firstNPlusOne = computed(() => rows.value.find((r) => r.nPlusOne));
const connections = computed(() => [...new Set(rows.value.map((r) => r.connection).filter(Boolean))].join(', '));
const nPlusOneGroups = computed(() => new Set(rows.value.filter((r) => r.nPlusOne).map((r) => r.pattern + r.file)).size);
const failed = computed(() => rows.value.filter((r) => r.failed).length);

const openId = ref<string | null>(null);

const copied = ref<string | null>(null);
const copy = async (text: string, key: string) => {
    try {
        await navigator.clipboard.writeText(text);
        copied.value = key;
        setTimeout(() => (copied.value = copied.value === key ? null : copied.value), 1500);
    } catch {}
};
const copyAll = () => copy(shown.value.map((r) => `${r.sql};`).join('\n\n'), 'all');
</script>

<template>
    <div class="h-full flex flex-col text-ld-md">
        <div class="shrink-0 flex items-center justify-between gap-x-3 gap-y-1 flex-wrap min-h-10 px-4 py-1 border-b border-line text-xs">
            <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-muted">
                <span
                    ><strong class="font-semibold text-(--lens-strong)"
                        ><template v-if="hidden">{{ rows.length }} of </template>{{ rows.length + hidden }}</strong
                    >
                    {{ rows.length + hidden === 1 ? 'query' : 'queries' }}<span
                        v-if="hidden"
                        class="text-(--lens-warn)"
                        title="Lens keeps the first entries of each tab (lens.max_entries in laradumps.yaml); the rest are counted, with their time"
                    >
                        · {{ hidden }} not kept</span
                    ></span
                >
                <span><span class="font-mono tabular-nums text-(--lens-strong)">{{ total.toFixed(2) }} ms</span> total</span>
                <span
                    v-if="firstNPlusOne"
                    class="flex items-center gap-1.5"
                    ><span class="size-1.5 rounded-full bg-(--lens-accent)"></span><span class="font-medium text-(--lens-strong)">N+1</span>
                    <template v-if="firstNPlusOne.file">in {{ firstNPlusOne.file }} · </template>{{ firstNPlusOne.nPlusOne }} calls<template v-if="nPlusOneGroups > 1"> · {{ nPlusOneGroups - 1 }} more</template></span
                >
                <span
                    v-if="failed"
                    class="text-error"
                    >{{ failed }} failed</span
                >
            </div>
            <div class="flex items-center gap-1">
                <span
                    v-if="connections"
                    class="px-2 font-mono text-ld-xs"
                    >{{ connections }}</span
                >
                <label class="flex items-center gap-1.5 h-7 px-2 rounded-md bg-(--lens-inset)">
                    <svg
                        class="w-3 h-3 text-muted"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        aria-hidden="true"
                    >
                        <circle cx="11" cy="11" r="7" />
                        <path d="M20 20l-4-4" />
                    </svg>
                    <input
                        v-model="filter"
                        placeholder="Filter queries"
                        aria-label="Filter queries"
                        class="w-40 border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-muted"
                    />
                </label>
                <button
                    type="button"
                    class="h-7 px-2 rounded-md text-muted cursor-pointer hover:bg-(--lens-inset) hover:text-(--lens-strong)"
                    :aria-pressed="sort === 'duration'"
                    @click="sort = sort === 'order' ? 'duration' : 'order'"
                >
                    Sort: {{ sort === 'order' ? 'Order' : 'Duration' }}
                </button>
                <button
                    type="button"
                    class="h-7 px-2 rounded-md text-muted cursor-pointer hover:bg-(--lens-inset) hover:text-(--lens-strong)"
                    :disabled="shown.length === 0"
                    @click="copyAll"
                >
                    {{ copied === 'all' ? 'Copied' : 'Copy all' }}
                </button>
            </div>
        </div>

        <div class="flex-1 min-h-0 overflow-auto flex flex-col">
            <div
                v-for="q in shown"
                :key="q.id"
                class="border-b border-(--lens-divider)"
                :class="q.failed ? 'bg-error/6' : q.nPlusOne ? 'bg-(--lens-accent)/5' : ''"
                data-lens-part="query"
            >
                <button
                    type="button"
                    class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 items-start w-full px-4 py-2.5 text-left cursor-pointer hover:bg-(--lens-inset)"
                    :aria-expanded="openId === q.id"
                    :title="openId === q.id ? undefined : `#${q.n}`"
                    @click="openId = openId === q.id ? null : q.id"
                >
                    <span class="min-w-0">
                        <span
                            class="block font-mono text-ld-md leading-[1.55] text-base-content"
                            :class="openId === q.id ? 'whitespace-pre-wrap break-words' : 'truncate'"
                            ><span
                                v-for="(p, i) in q.parts"
                                :key="i"
                                :class="p.c"
                                >{{ p.t }}</span
                            ></span
                        >
                        <span
                            v-if="q.error"
                            class="block mt-1 font-mono text-xs text-error break-all"
                            >{{ q.error }}</span
                        >
                    </span>
                    <span
                        class="text-right font-mono text-xs tabular-nums"
                        :class="timeColor(q.ms)"
                        >{{ formatTime(q.ms) }}</span
                    >
                    <span class="min-w-0 truncate font-mono text-ld-xs text-muted">{{ q.file }}</span>
                    <span class="flex flex-wrap justify-end items-center gap-1.5 whitespace-nowrap">
                        <span
                            v-if="q.failed"
                            class="px-1.5 py-px rounded bg-error text-(--lens-warn-content) font-mono font-medium text-ld-2xs uppercase"
                            >failed</span
                        >
                        <span
                            v-if="q.nPlusOne"
                            class="px-1.5 py-px rounded bg-(--lens-selected) text-warning font-mono font-medium text-ld-2xs uppercase"
                            title="Same query with different bindings, run from the same line"
                            >N+1 ×{{ q.nPlusOne }} same shape</span
                        >
                        <span
                            v-if="q.duplicate"
                            class="px-1.5 py-px rounded bg-(--lens-selected) text-warning font-mono font-medium text-ld-2xs uppercase"
                            title="The exact same query, bindings included, ran more than once"
                            >duplicate ×{{ q.duplicate }}</span
                        >
                        <span
                            v-if="q.slow"
                            class="px-1.5 py-px rounded bg-(--lens-selected) text-error font-mono font-medium text-ld-2xs uppercase"
                            :title="`Slower than lens.slow_query_ms (${slowQueryMs} ms)`"
                            >slow</span
                        >
                        <span
                            v-if="q.nPlusOneHint"
                            class="px-1.5 py-px rounded border border-(--lens-accent)/45 text-warning font-mono text-ld-2xs hover:bg-(--lens-accent)/10"
                            :title="`Click to copy ${q.nPlusOneHint}`"
                            @click.stop="copy(q.nPlusOneHint, `hint-${q.id}`)"
                            >{{ copied === `hint-${q.id}` ? 'copied' : `Try ${q.nPlusOneHint}` }}</span
                        >
                    </span>
                </button>
                <div
                    v-if="openId === q.id"
                    class="grid grid-cols-1 @2xl:grid-cols-2 gap-3 px-4 pb-3.5"
                >
                    <div class="min-w-0 px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)">
                        <div class="mb-1.5 text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">Trace</div>
                        <div
                            v-for="(frame, i) in q.trace"
                            :key="i"
                            class="font-mono text-xs leading-[1.7] break-all"
                        >
                            <a
                                v-if="frame.href"
                                :href="frame.href"
                                class="text-(--lens-link) hover:underline"
                                >{{ frame.label }}</a
                            >
                            <span v-else>{{ frame.label }}</span>
                        </div>
                        <p
                            v-if="q.trace.length === 0"
                            class="text-xs text-muted"
                        >
                            No trace recorded.
                        </p>
                    </div>
                    <div class="min-w-0 px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)">
                        <div class="mb-1.5 text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">{{ explainUrl || q.explain.length ? 'Explain' : 'SQL' }}</div>
                        <div
                            v-for="(line, i) in q.explain"
                            :key="i"
                            class="font-mono text-xs leading-[1.7] text-base-content"
                        >
                            {{ line }}
                        </div>
                        <template v-if="explained[q.id]?.status === 'ready'">
                            <div
                                v-for="(row, i) in (explained[q.id] as { rows: Record<string, unknown>[] }).rows"
                                :key="`x${i}`"
                                class="font-mono text-xs leading-[1.7] text-base-content break-all"
                            >
                                {{ explainRow(row) }}
                            </div>
                        </template>
                        <div
                            v-else-if="explained[q.id]?.status === 'failed'"
                            class="text-xs leading-[1.7] text-error break-all"
                        >
                            {{ (explained[q.id] as { error: string }).error }}
                        </div>
                        <div
                            v-else-if="q.explain.length === 0 && explainUrl"
                            class="text-xs leading-[1.7] text-muted"
                        >
                            {{ explained[q.id]?.status === 'loading' ? 'Running EXPLAIN…' : 'Run EXPLAIN to see how the database reads this query.' }}
                        </div>
                        <div class="flex flex-wrap gap-2 mt-2.5">
                            <button
                                v-if="explainUrl && /^\s*select\b/i.test(q.sql)"
                                type="button"
                                class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) cursor-pointer disabled:opacity-60"
                                :disabled="explained[q.id]?.status === 'loading'"
                                @click="runExplain(q)"
                            >
                                {{ explained[q.id]?.status === 'ready' ? 'Run again' : 'Run EXPLAIN' }}
                            </button>
                            <button
                                type="button"
                                class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) cursor-pointer"
                                @click="copy(q.pattern, `${q.id}:sql`)"
                            >
                                {{ copied === `${q.id}:sql` ? 'Copied' : 'Copy SQL' }}
                            </button>
                            <button
                                type="button"
                                class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) cursor-pointer"
                                @click="copy(q.sql, `${q.id}:bound`)"
                            >
                                {{ copied === `${q.id}:bound` ? 'Copied' : 'Copy with bindings' }}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            <slot />
            <slot name="tail" />
        </div>
    </div>
</template>
