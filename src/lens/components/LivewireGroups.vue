<script lang="ts">
import { h } from 'vue';
import VueJsonPretty from 'vue-json-pretty';
import type { LivewireComponent } from '../stores/livewire';

export type LivewireRow = { key: string; request_id: string; at: number | null; component: LivewireComponent };
export type LivewireGroup = { id: string; row: LivewireRow; earlier: LivewireRow[] };

const MAGIC = ['$set', '$sync', '$commit'];
const isListener = (method: string) => method === '__dispatch';

const short = (value: unknown): string => {
    if (value === null || value === undefined) return 'null';
    if (Array.isArray(value)) return `array(${value.length})`;
    if (typeof value === 'object') return `object(${Object.keys(value as object).length})`;
    const text = typeof value === 'string' ? JSON.stringify(value) : String(value);
    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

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

export const summaryOf = (c: LivewireComponent) => {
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

export const actionClass = (c: LivewireComponent) =>
    errorCount(c) > 0
        ? 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)'
        : c.action === 'mount'
          ? 'bg-(--lens-post-soft) text-(--lens-post) ring-1 ring-inset ring-(--lens-post-ring)'
          : 'bg-(--lens-get-soft) text-(--lens-get) ring-1 ring-inset ring-(--lens-get-ring)';
</script>

<script setup lang="ts">
import CopyForAi from './CopyForAi.vue';

defineProps<{ groups: LivewireGroup[]; open?: boolean; plain?: boolean }>();

const aiItem = (row: LivewireRow) => ({
    id: `livewire-${row.component.id}`,
    kind: 'livewire',
    title: row.component.name,
    livewire: { component: row.component.id, name: row.component.name, state: row.component.state }
});
</script>

<template>
    <details
        v-for="({ id, row, earlier }, i) in groups"
        :open="open || undefined"
        :key="id"
        :data-component="id"
        class="group border-b border-(--lens-divider)"
        :class="plain ? '' : 'open:bg-(--lens-selected)/30'"
        data-lens-part="livewire"
    >
        <summary
            class="grid grid-cols-[1.5rem_minmax(0,1fr)] @xl:grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3 gap-y-1 items-start px-3 sm:px-4 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-(--lens-inset)"
        >
            <span class="pt-px font-mono text-xs text-faint tabular-nums">{{ i + 1 }}</span>
            <span class="min-w-0 flex flex-col gap-1">
                <span class="flex items-center gap-2 min-w-0">
                    <span
                        class="shrink-0 px-1.5 py-px rounded-md text-ld-2xs font-mono font-medium"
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
                    class="px-1.5 py-px rounded-md bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring) font-medium text-ld-2xs"
                    >{{ errorCount(row.component) }} {{ errorCount(row.component) === 1 ? 'error' : 'errors' }}</span
                >
                <span
                    v-if="row.component.dispatches.length"
                    :title="row.component.dispatches.map((d) => d.name).join(', ')"
                    >{{ row.component.dispatches.length }}
                    {{ row.component.dispatches.length === 1 ? 'event' : 'events' }}</span
                >
                <span v-if="earlier.length">{{ earlier.length + 1 }} reqs</span>
                <span class="font-mono tabular-nums text-faint">{{ time(row.at) }}</span>
                <CopyForAi
                    class="px-2 py-0.5 rounded-md border border-line bg-(--lens-inset) text-ld-xs text-muted hover:text-(--lens-strong) cursor-pointer"
                    :request-id="row.request_id"
                    :item="aiItem(row)"
                />
            </span>
        </summary>
        <div class="grid grid-cols-1 @2xl:grid-cols-2 gap-3 px-3 sm:px-4 pb-3.5 @xl:pl-[3.125rem]">
            <div
                class="min-w-0 flex flex-col gap-3 font-mono text-xs leading-[1.7]"
                :class="plain ? 'py-1' : 'px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)'"
            >
                <section v-if="Object.keys(row.component.errors).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Errors</h4>
                    <div
                        v-for="(messages, field) in row.component.errors"
                        :key="field"
                        class="text-(--lens-error) break-all"
                    >
                        {{ field }}: {{ Array.isArray(messages) ? messages.join(' ') : messages }}
                    </div>
                </section>
                <section v-if="callsOf(row.component).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Calls</h4>
                    <div
                        v-for="(call, n) in callsOf(row.component)"
                        :key="n"
                        class="break-all text-base-content"
                    >
                        {{ callText(call) }}
                    </div>
                </section>
                <section v-if="Object.keys(row.component.updates).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Updates</h4>
                    <div
                        v-for="(value, key) in row.component.updates"
                        :key="key"
                        class="break-all"
                    >
                        <span class="text-(--lens-strong)">{{ key }}</span> = {{ short(value) }}
                    </div>
                </section>
                <section v-if="Object.keys(row.component.changes).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Changed</h4>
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
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Dispatched</h4>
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
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Earlier</h4>
                    <div
                        v-for="entry in earlier"
                        :key="entry.key"
                        class="break-all"
                    >
                        <span class="text-muted tabular-nums mr-2">{{ time(entry.at) }}</span>
                        <span
                            class="mr-2 px-1 py-px rounded-md text-ld-2xs font-mono font-medium"
                            :class="actionClass(entry.component)"
                            >{{ entry.component.action }}</span
                        >{{ summaryOf(entry.component) }}
                        <div
                            v-for="(change, key) in entry.component.changes"
                            :key="key"
                            class="pl-3 sm:pl-4"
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
                    No changes in this request.
                </p>
            </div>
            <div
                class="min-w-0 font-mono text-xs leading-[1.7]"
                :class="plain ? 'py-1' : 'px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)'"
            >
                <h4 class="mb-1 font-sans text-xs font-medium text-muted">State · {{ sizeOf(row.component.size) }}</h4>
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
                    Too large to display.
                </p>
            </div>
        </div>
    </details>
</template>
