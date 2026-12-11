<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import type { Payload } from '@ui/types/Payload';
import type { IdeHandle } from '@ui/types/IdeHandle';
import { generateLink } from '@ui/utils/ideHandler';
import { callSiteOf, longSqlLabel, slowQueryMs, suggestRelation } from '../query-stats';
import CopyForAi from '../components/CopyForAi.vue';

const props = defineProps<{
    items: Payload[];
    overflow?: { count: number; ms: number };
    explainUrl?: (requestId: string, payloadId: string) => string;
    focusId?: string | null;
}>();
const emit = defineEmits<{ (e: 'focused'): void }>();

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
const slowFolded = (q: { slow: boolean; failed: boolean; nPlusOne: number; duplicate: number }) =>
    q.slow && q.failed && (q.nPlusOne > 0 || q.duplicate > 0);
const timeColor = (ms: number | null) =>
    ms === null ? 'text-muted' : isSlow(ms) ? 'text-error' : ms > 5 ? 'text-(--lens-warn)' : 'text-muted';

const relative = (file: string, handle?: IdeHandle) => {
    for (const root of [handle?.workdir, handle?.project_path]) {
        if (root && file.startsWith(root)) return file.slice(root.length).replace(/^[\\/]+/, '');
    }
    return file;
};

const explainOf = (nodes: unknown) => {
    const list = (Array.isArray(nodes) ? nodes : []) as ExplainNode[];
    return list.map((n) =>
        [
            n.table_name,
            `type: ${n.access_type ?? '?'}`,
            `key: ${n.key || 'none'}`,
            n.rows_examined_per_scan !== undefined ? `rows: ${n.rows_examined_per_scan}` : ''
        ]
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
        `${item.request_id ?? ''}\0${item.queries.query.connectionName ?? ''}\0${item.queries.query.pattern}\0${callSiteOf(item)}`;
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
            trace: (q.trace?.length
                ? q.trace
                : handle?.real_path
                  ? [{ file: handle.real_path, line: Number(handle.line) }]
                  : []
            ).map((frame) => ({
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

type Explained =
    { status: 'loading' } | { status: 'ready'; rows: Record<string, unknown>[] } | { status: 'failed'; error: string };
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
const nPlusOneGroups = computed(
    () => new Set(rows.value.filter((r) => r.nPlusOne).map((r) => r.pattern + r.file)).size
);
const failed = computed(() => rows.value.filter((r) => r.failed).length);

const openId = ref<string | null>(null);
const highlightId = ref<string | null>(null);
const fullId = ref<string | null>(null);
const sqlOverflows = ref(false);
let openSql: HTMLElement | null = null;
watch(
    openId,
    async () => {
        fullId.value = null;
        await nextTick();
        sqlOverflows.value = openSql !== null && openSql.scrollHeight > openSql.clientHeight + 1;
    },
    { flush: 'post' }
);
const list = ref<HTMLElement | null>(null);
let highlightTimer: ReturnType<typeof setTimeout> | null = null;
watch(
    () => props.focusId,
    async (id) => {
        if (!id || !props.items.some((item) => item.id === id)) return;
        emit('focused');
        filter.value = '';
        openId.value = id;
        highlightId.value = id;
        await nextTick();
        list.value?.querySelector(`[data-query-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' });
        if (highlightTimer) clearTimeout(highlightTimer);
        highlightTimer = setTimeout(() => (highlightId.value = null), 2400);
    },
    { immediate: true }
);
onUnmounted(() => {
    if (highlightTimer) clearTimeout(highlightTimer);
});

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
        <div
            class="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-10 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <div class="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-muted">
                <span
                    ><strong class="font-semibold font-mono text-(--lens-strong) tabular-nums"
                        ><template v-if="hidden">{{ rows.length }} of </template>{{ rows.length + hidden }}</strong
                    >
                    {{ rows.length + hidden === 1 ? 'query' : 'queries'
                    }}<span
                        v-if="hidden"
                        class="text-(--lens-warn)"
                        title="Entries past lens.max_entries are counted with their time"
                    >
                        · {{ hidden }} truncated</span
                    ></span
                >
                <span
                    ><span class="font-mono tabular-nums text-(--lens-strong)">{{ total.toFixed(2) }} ms</span></span
                >
                <span
                    v-if="firstNPlusOne"
                    class="inline-flex items-center gap-1 px-1.5 py-px rounded-md bg-(--lens-warn-soft) text-(--lens-warn) font-medium"
                    >N+1 · {{ firstNPlusOne.nPlusOne }} calls<template v-if="nPlusOneGroups > 1">
                        · +{{ nPlusOneGroups - 1 }}</template
                    ></span
                >
                <span
                    v-if="failed"
                    class="inline-flex items-center px-1.5 py-px rounded-md bg-(--lens-error-soft) text-(--lens-error) font-medium"
                    >{{ failed }} failed</span
                >
            </div>
            <div class="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                <span
                    v-if="connections"
                    class="hidden sm:inline px-1.5 font-mono text-ld-xs text-muted"
                    >{{ connections }}</span
                >
                <label
                    class="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[8rem] h-7 px-2 rounded-md border border-line bg-base-100"
                >
                    <svg
                        class="w-3 h-3 shrink-0 text-muted"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        aria-hidden="true"
                    >
                        <circle
                            cx="11"
                            cy="11"
                            r="7"
                        />
                        <path d="M20 20l-4-4" />
                    </svg>
                    <input
                        v-model="filter"
                        placeholder="Filter queries"
                        aria-label="Filter queries"
                        class="w-full sm:w-40 border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-faint"
                    />
                </label>
                <button
                    type="button"
                    class="h-7 px-2 rounded-md border border-line text-muted cursor-pointer hover:bg-(--lens-raised) hover:text-(--lens-strong)"
                    :aria-pressed="sort === 'duration'"
                    @click="sort = sort === 'order' ? 'duration' : 'order'"
                >
                    {{ sort === 'order' ? 'Order' : 'Slowest' }}
                </button>
                <button
                    type="button"
                    class="h-7 px-2 rounded-md border border-line text-muted cursor-pointer hover:bg-(--lens-raised) hover:text-(--lens-strong)"
                    :disabled="shown.length === 0"
                    @click="copyAll"
                >
                    {{ copied === 'all' ? 'Copied' : 'Copy all' }}
                </button>
            </div>
        </div>

        <div
            ref="list"
            class="flex-1 min-h-0 overflow-auto flex flex-col"
        >
            <div
                v-for="q in shown"
                :key="q.id"
                class="border-b border-(--lens-divider) transition-shadow duration-500"
                :class="[
                    q.failed ? 'bg-(--lens-error-soft)/35' : q.nPlusOne ? 'bg-(--lens-warn-soft)/25' : '',
                    highlightId === q.id ? 'bg-(--lens-accent-soft) shadow-[inset_2px_0_0_var(--lens-accent)]' : ''
                ]"
                :data-query-id="q.id"
                data-lens-part="query"
            >
                <button
                    type="button"
                    class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-4 gap-y-1 items-start w-full px-3 sm:px-4 py-2.5 text-left cursor-pointer hover:bg-(--lens-inset)"
                    :aria-expanded="openId === q.id"
                    :title="openId === q.id ? undefined : `#${q.n}`"
                    @click="openId = openId === q.id ? null : q.id"
                >
                    <span class="min-w-0">
                        <span
                            :ref="
                                (el) => {
                                    if (openId === q.id) openSql = el as HTMLElement | null;
                                }
                            "
                            class="font-mono text-ld-md leading-[1.55] text-base-content"
                            :class="
                                openId === q.id
                                    ? ['whitespace-pre-wrap break-words', fullId === q.id ? 'block' : 'line-clamp-10']
                                    : 'block truncate'
                            "
                            ><span
                                v-for="(p, i) in q.parts"
                                :key="i"
                                :class="p.c"
                                >{{ p.t }}</span
                            ></span
                        >
                        <span
                            v-if="q.error"
                            class="block mt-1 font-mono text-xs text-(--lens-error) break-all"
                            >{{ q.error }}</span
                        >
                    </span>
                    <span
                        class="text-right font-mono text-xs tabular-nums"
                        :class="timeColor(q.ms)"
                        >{{ formatTime(q.ms) }}</span
                    >
                    <span class="min-w-0 truncate font-mono text-ld-xs text-muted">{{ q.file }}</span>
                    <span class="flex flex-wrap justify-end items-center gap-1 whitespace-nowrap">
                        <span
                            v-if="q.failed"
                            class="px-1.5 py-px rounded-md bg-(--lens-error-soft) text-(--lens-error) font-mono font-medium text-ld-2xs"
                            >failed</span
                        >
                        <span
                            v-if="q.nPlusOne"
                            class="px-1.5 py-px rounded-md bg-(--lens-warn-soft) text-(--lens-warn) font-mono font-medium text-ld-2xs"
                            title="Same query shape with different bindings from the same line"
                            >N+1 ×{{ q.nPlusOne }}</span
                        >
                        <span
                            v-else-if="q.duplicate"
                            class="px-1.5 py-px rounded-md bg-(--lens-raised) text-muted font-mono font-medium text-ld-2xs"
                            title="Identical query and bindings repeated"
                            >dup ×{{ q.duplicate }}</span
                        >
                        <span
                            v-if="longSqlLabel(q.sql)"
                            class="px-1.5 py-px rounded-md bg-(--lens-raised) text-muted font-mono font-medium text-ld-2xs"
                            :title="`${q.sql.length.toLocaleString()} characters`"
                            >{{ longSqlLabel(q.sql) }}</span
                        >
                        <span
                            v-if="q.slow && !slowFolded(q)"
                            class="px-1.5 py-px rounded-md bg-(--lens-error-soft) text-(--lens-error) font-mono font-medium text-ld-2xs"
                            :title="`Slower than ${slowQueryMs} ms`"
                            >slow</span
                        >
                    </span>
                </button>
                <div
                    v-if="openId === q.id"
                    class="flex flex-col gap-2.5 px-3 sm:px-4 pb-3.5"
                >
                    <button
                        v-if="sqlOverflows || fullId === q.id"
                        type="button"
                        class="self-start -mt-1 text-xs font-medium text-(--lens-accent-text) cursor-pointer hover:underline"
                        :aria-expanded="fullId === q.id"
                        @click="fullId = fullId === q.id ? null : q.id"
                    >
                        {{ fullId === q.id ? 'Show less' : 'Show more' }}
                    </button>
                    <div
                        v-if="q.nPlusOneHint || (q.nPlusOne && q.duplicate) || slowFolded(q)"
                        class="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border border-(--lens-warn-ring) bg-(--lens-warn-soft) text-xs text-(--lens-warn)"
                    >
                        <span v-if="slowFolded(q)">Slower than {{ slowQueryMs }} ms.</span>
                        <span v-if="q.duplicate">Repeated {{ q.duplicate }}× with identical bindings.</span>
                        <span v-if="q.nPlusOneHint">Suggestion:</span>
                        <button
                            v-if="q.nPlusOneHint"
                            type="button"
                            class="px-2 py-0.5 rounded-md border border-(--lens-warn-ring) bg-base-100 font-mono text-ld-xs text-(--lens-strong) cursor-pointer hover:bg-(--lens-raised)"
                            @click.stop="copy(q.nPlusOneHint, `hint-${q.id}`)"
                        >
                            {{ copied === `hint-${q.id}` ? 'Copied' : q.nPlusOneHint }}
                        </button>
                    </div>
                    <div class="grid grid-cols-1 @2xl:grid-cols-2 gap-3">
                        <div class="min-w-0 px-3 py-2.5 rounded-md bg-(--lens-inset)">
                            <div class="mb-1.5 text-xs font-medium text-muted">Trace</div>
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
                        <div class="min-w-0 px-3 py-2.5 rounded-md bg-(--lens-inset)">
                            <div class="mb-1.5 text-xs font-medium text-muted">
                                {{ explainUrl || q.explain.length ? 'Explain' : 'SQL' }}
                            </div>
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
                                class="text-xs leading-[1.7] text-(--lens-error) break-all"
                            >
                                {{ (explained[q.id] as { error: string }).error }}
                            </div>
                            <div
                                v-else-if="q.explain.length === 0 && explainUrl"
                                class="text-xs leading-[1.7] text-muted"
                            >
                                {{
                                    explained[q.id]?.status === 'loading'
                                        ? 'Running EXPLAIN…'
                                        : 'Run EXPLAIN to inspect the query plan.'
                                }}
                            </div>
                            <div class="flex flex-wrap gap-2 mt-2.5">
                                <button
                                    v-if="explainUrl && /^\s*select\b/i.test(q.sql)"
                                    type="button"
                                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) text-xs cursor-pointer disabled:opacity-60"
                                    :disabled="explained[q.id]?.status === 'loading'"
                                    @click="runExplain(q)"
                                >
                                    {{ explained[q.id]?.status === 'ready' ? 'Run again' : 'Run EXPLAIN' }}
                                </button>
                                <button
                                    type="button"
                                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) text-xs cursor-pointer"
                                    @click="copy(q.pattern, `${q.id}:sql`)"
                                >
                                    {{ copied === `${q.id}:sql` ? 'Copied' : 'Copy SQL' }}
                                </button>
                                <button
                                    type="button"
                                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) text-xs cursor-pointer"
                                    @click="copy(q.sql, `${q.id}:bound`)"
                                >
                                    {{ copied === `${q.id}:bound` ? 'Copied' : 'Copy with bindings' }}
                                </button>
                                <CopyForAi
                                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) text-xs cursor-pointer"
                                    :request-id="q.requestId"
                                    :item="{ id: q.id, kind: 'query', title: q.file || 'query', detail: [q.pattern] }"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <slot />
            <slot name="tail" />
        </div>
    </div>
</template>
