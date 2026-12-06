<script setup lang="ts">
import { computed, h, onUnmounted, ref } from 'vue';
import VueJsonPretty from 'vue-json-pretty';
import type { LivewireComponent } from '../stores/livewire';

export type LivewireRow = { key: string; request_id: string; at: number | null; component: LivewireComponent };

const props = defineProps<{ rows: LivewireRow[] }>();

// One row per component: the newest entry leads, older requests become its history.
type Group = { id: string; row: LivewireRow; earlier: LivewireRow[] };
const groups = computed<Group[]>(() => {
    const byId = new Map<string, LivewireRow[]>();
    for (const row of props.rows) byId.set(row.component.id, [...(byId.get(row.component.id) ?? []), row]);
    return [...byId].map(([id, entries]) => ({
        id,
        row: entries[entries.length - 1],
        earlier: entries.slice(0, -1).reverse()
    }));
});

const picker = window.__laradumpsLivewire;
const outline = (id: string | null) => {
    if (typeof picker?.hover === 'function') picker.hover(id);
};
onUnmounted(() => outline(null));

const MAGIC = ['$set', '$sync', '$commit'];
const isListener = (method: string) => method === '__dispatch';

const short = (value: unknown): string => {
    if (value === null || value === undefined) return 'null';
    if (Array.isArray(value)) return `array(${value.length})`;
    if (typeof value === 'object') return `object(${Object.keys(value as object).length})`;
    const text = typeof value === 'string' ? JSON.stringify(value) : String(value);
    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

// Arrays and objects open in place, so a change reads without leaving the row.
const Value = (p: { value: unknown; old?: boolean }) => {
    const tone = p.old ? 'text-muted line-through' : '';
    if (p.value === null || typeof p.value !== 'object') return h('span', { class: tone }, short(p.value));
    return h('details', { class: 'inline-block align-top max-w-full' }, [
        h('summary', { class: `cursor-pointer ${tone}` }, short(p.value)),
        h(VueJsonPretty, { data: p.value as any, deep: 1, showLength: true, showLine: false })
    ]);
};
Value.props = ['value', 'old'];

const callsOf = (c: LivewireComponent) => c.calls.filter((call) => !MAGIC.includes(call.method));
const callText = (call: { method: string; params: unknown[] }) =>
    isListener(call.method)
        ? `on ${String(call.params?.[0] ?? '')}`
        : `${call.method}(${(call.params ?? []).map(short).join(', ')})`;

const summaryOf = (c: LivewireComponent) => {
    if (c.action === 'mount') return '';
    const calls = callsOf(c).map((call) =>
        isListener(call.method) ? `on ${call.params?.[0] ?? ''}` : `${call.method}()`
    );
    const models = Object.keys(c.updates).map((key) => `$set(${key})`);
    return [...calls, ...models].join(', ');
};

const sizeOf = (size: number | string) =>
    typeof size === 'string' ? size : size >= 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`;
const errorCount = (c: LivewireComponent) =>
    Object.values(c.errors).reduce((sum, messages) => sum + (Array.isArray(messages) ? messages.length : 1), 0);
const time = (at: number | null) => (at === null ? '' : new Date(at * 1000).toLocaleTimeString([], { hour12: false }));

const actionClass = (c: LivewireComponent) =>
    errorCount(c) > 0
        ? 'bg-error/15 text-error'
        : c.action === 'mount'
          ? 'bg-success/15 text-success'
          : 'bg-info/15 text-info';

const filter = ref('');
const shownGroups = computed(() => {
    const term = filter.value.trim().toLowerCase();
    if (!term) return groups.value;
    return groups.value.filter(({ row }) =>
        [row.component.name, summaryOf(row.component), ...Object.keys(row.component.changes)].some((text) =>
            text.toLowerCase().includes(term)
        )
    );
});
</script>

<template>
    <div class="h-full flex flex-col text-ld-md">
        <div
            class="shrink-0 flex items-center justify-between gap-x-3 gap-y-1 flex-wrap min-h-10 px-3.5 py-1 border-b border-line text-xs"
        >
            <div class="flex items-center gap-3.5 text-muted">
                <span
                    ><strong class="font-semibold text-(--lens-strong)"
                        ><template v-if="filter">{{ shownGroups.length }} of </template>{{ groups.length }}
                        {{ groups.length === 1 ? 'component' : 'components' }}</strong
                    ></span
                >
            </div>
            <div class="flex items-center gap-2">
                <label class="flex items-center gap-1.5 px-2 py-1 rounded-md border border-line bg-(--lens-inset)">
                    <svg
                        class="w-3 h-3 text-muted"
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
                        placeholder="Filter components"
                        aria-label="Filter components"
                        class="w-40 border-0 outline-none bg-transparent text-(--lens-strong) placeholder:text-muted"
                    />
                </label>
            </div>
        </div>
        <div class="flex-1 min-h-0 overflow-auto">
            <details
                v-for="({ id, row, earlier }, i) in shownGroups"
                :key="id"
                :data-component="id"
                class="group border-b border-(--lens-divider) open:bg-(--lens-selected)/30"
                data-lens-part="livewire"
                @mouseenter="outline(row.component.id)"
                @mouseleave="outline(null)"
            >
                <summary
                    class="grid grid-cols-[1.75rem_minmax(0,1fr)] @xl:grid-cols-[1.75rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-start px-3.5 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-(--lens-selected)/40"
                >
                    <span class="pt-px font-mono text-xs text-(--lens-faint) tabular-nums">{{ i + 1 }}</span>
                    <span class="min-w-0 flex flex-col gap-1">
                        <span class="flex items-center gap-2 min-w-0">
                            <span
                                class="shrink-0 px-1.5 py-px rounded text-ld-xs font-semibold uppercase tracking-[0.02em]"
                                :class="actionClass(row.component)"
                                >{{ row.component.action }}</span
                            >
                            <span
                                class="min-w-0 truncate font-mono text-ld-md text-(--lens-strong)"
                                :title="row.component.name"
                                >{{ row.component.name }}</span
                            >
                        </span>
                        <span
                            v-if="summaryOf(row.component)"
                            class="block font-mono text-xs text-muted truncate"
                            :title="summaryOf(row.component)"
                            >{{ summaryOf(row.component) }}</span
                        >
                    </span>
                    <span
                        class="col-start-2 @xl:col-start-auto flex flex-wrap @xl:flex-nowrap items-center gap-x-3 gap-y-1 whitespace-nowrap text-xs text-muted"
                    >
                        <span
                            v-if="errorCount(row.component)"
                            class="px-1.5 py-px rounded bg-error text-(--lens-warn-content) font-semibold text-ld-xs"
                            >{{ errorCount(row.component) }}
                            {{ errorCount(row.component) === 1 ? 'error' : 'errors' }}</span
                        >
                        <span
                            v-if="row.component.dispatches.length"
                            :title="row.component.dispatches.map((d) => d.name).join(', ')"
                            >{{ row.component.dispatches.length }}
                            {{ row.component.dispatches.length === 1 ? 'event' : 'events' }}</span
                        >
                        <span v-if="earlier.length">{{ earlier.length + 1 }} requests</span>
                        <span class="font-mono tabular-nums">{{ time(row.at) }}</span>
                    </span>
                </summary>
                <div class="grid grid-cols-1 @2xl:grid-cols-2 gap-3 pr-3.5 pb-3.5 pl-3.5 @xl:pl-[3.375rem]">
                    <div
                        class="min-w-0 flex flex-col gap-3 px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset) font-mono text-xs leading-[1.7]"
                    >
                        <section v-if="Object.keys(row.component.errors).length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Errors
                            </h4>
                            <div
                                v-for="(messages, field) in row.component.errors"
                                :key="field"
                                class="text-error break-all"
                            >
                                {{ field }}: {{ Array.isArray(messages) ? messages.join(' ') : messages }}
                            </div>
                        </section>
                        <section v-if="callsOf(row.component).length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Calls
                            </h4>
                            <div
                                v-for="(call, n) in callsOf(row.component)"
                                :key="n"
                                class="break-all text-base-content"
                            >
                                {{ callText(call) }}
                            </div>
                        </section>
                        <section v-if="Object.keys(row.component.updates).length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Updates
                            </h4>
                            <div
                                v-for="(value, key) in row.component.updates"
                                :key="key"
                                class="break-all"
                            >
                                <span class="text-(--lens-strong)">{{ key }}</span> = {{ short(value) }}
                            </div>
                        </section>
                        <section v-if="Object.keys(row.component.changes).length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Changed
                            </h4>
                            <div
                                v-for="(change, key) in row.component.changes"
                                :key="key"
                                class="break-all"
                            >
                                <span class="text-(--lens-strong)">{{ key }}</span
                                >:
                                <Value
                                    :value="change[0]"
                                    old
                                />
                                <span class="text-muted"> → </span>
                                <Value :value="change[1]" />
                            </div>
                        </section>
                        <section v-if="row.component.dispatches.length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Dispatched
                            </h4>
                            <div
                                v-for="(event, n) in row.component.dispatches"
                                :key="n"
                                class="break-all"
                            >
                                <span class="text-(--lens-strong)">{{ event.name }}</span
                                ><span
                                    v-if="event.params !== undefined"
                                    class="text-muted"
                                >
                                    {{ short(event.params) }}</span
                                >
                            </div>
                        </section>
                        <section v-if="earlier.length">
                            <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                                Earlier
                            </h4>
                            <div
                                v-for="entry in earlier"
                                :key="entry.key"
                                class="break-all"
                            >
                                <span class="text-muted tabular-nums mr-2">{{ time(entry.at) }}</span>
                                <span
                                    class="mr-2 px-1 rounded text-ld-2xs font-sans font-semibold uppercase"
                                    :class="actionClass(entry.component)"
                                    >{{ entry.component.action }}</span
                                >{{ summaryOf(entry.component) }}
                                <div
                                    v-for="(change, key) in entry.component.changes"
                                    :key="key"
                                    class="pl-4"
                                >
                                    <span class="text-(--lens-strong)">{{ key }}</span
                                    >:
                                    <Value
                                        :value="change[0]"
                                        old
                                    />
                                    <span class="text-muted"> → </span>
                                    <Value :value="change[1]" />
                                </div>
                            </div>
                        </section>
                        <p
                            v-if="
                                !Object.keys(row.component.errors).length &&
                                !callsOf(row.component).length &&
                                !Object.keys(row.component.updates).length &&
                                !Object.keys(row.component.changes).length &&
                                !row.component.dispatches.length &&
                                !earlier.length
                            "
                            class="font-sans text-muted"
                        >
                            Nothing changed in this request.
                        </p>
                    </div>
                    <div
                        class="min-w-0 px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset) font-mono text-xs leading-[1.7]"
                    >
                        <h4 class="mb-1 font-sans text-ld-xs font-semibold tracking-[0.04em] uppercase text-muted">
                            State · {{ sizeOf(row.component.size) }}
                        </h4>
                        <VueJsonPretty
                            v-if="row.component.state !== null"
                            :data="row.component.state as any"
                            :deep="1"
                            :show-length="true"
                            :show-line="false"
                        />
                        <p
                            v-else
                            class="font-sans text-muted"
                        >
                            Too large to keep in Lens.
                        </p>
                    </div>
                </div>
            </details>
            <p
                v-if="filter && !shownGroups.length"
                class="px-3.5 py-3 text-muted"
            >
                No component matches “{{ filter }}”.
            </p>
        </div>
    </div>
</template>
