<script lang="ts">
import { h } from 'vue';
import VueJsonPretty from 'vue-json-pretty';
import type { InertiaEntry } from '../inertia-collector';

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

const sizeOf = (size: number) => (size >= 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`);
const time = (at: number) => new Date(at).toLocaleTimeString([], { hour12: false });
const errorList = (v: InertiaEntry) =>
    Object.entries(v.errors).flatMap(([field, value]) =>
        value && typeof value === 'object' && !Array.isArray(value)
            ? Object.entries(value as Record<string, unknown>).map(([inner, text]) => [
                  `${field}.${inner}`,
                  String(text)
              ])
            : [[field, Array.isArray(value) ? value.join(' ') : String(value)]]
    );
const propRows = (v: InertiaEntry) => Object.entries(v.sizes).sort((a, b) => b[1] - a[1]);
const deferredList = (v: InertiaEntry) =>
    Object.entries(v.deferred).map(([group, keys]) => `${group}: ${keys.join(', ')}`);

export const label = (v: InertiaEntry) => (v.status === 'ok' ? v.kind : v.status);
const badgeClass = (v: InertiaEntry) =>
    v.status === 'error' || v.status === 'exception' || v.status === 'invalid'
        ? 'bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring)'
        : v.status === 'cancelled'
          ? 'bg-(--lens-inset) text-muted ring-1 ring-inset ring-(--lens-line-strong)'
          : v.kind === 'load'
            ? 'bg-(--lens-post-soft) text-(--lens-post) ring-1 ring-inset ring-(--lens-post-ring)'
            : 'bg-(--lens-get-soft) text-(--lens-get) ring-1 ring-inset ring-(--lens-get-ring)';
</script>

<script setup lang="ts">
defineProps<{ visits: InertiaEntry[]; open?: boolean; plain?: boolean }>();
</script>

<template>
    <details
        v-for="(v, i) in visits"
        :open="open || undefined"
        :key="v.id"
        class="group border-b border-(--lens-divider)"
        :class="plain ? '' : 'open:bg-(--lens-selected)/30'"
        data-lens-part="inertia"
    >
        <summary
            class="grid grid-cols-[1.5rem_minmax(0,1fr)] @xl:grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3 gap-y-1 items-start px-3 sm:px-4 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-(--lens-inset)"
        >
            <span class="pt-px font-mono text-xs text-faint tabular-nums">{{ visits.length - i }}</span>
            <span class="min-w-0 flex flex-col gap-1">
                <span class="flex items-center gap-2 min-w-0">
                    <span
                        class="shrink-0 px-1.5 py-px rounded-md text-ld-2xs font-mono font-medium"
                        :class="badgeClass(v)"
                        >{{ label(v) }}</span
                    >
                    <span class="shrink-0 font-mono text-xs text-muted">{{ v.method }}</span>
                    <span
                        class="min-w-0 truncate font-mono text-ld-md text-(--lens-strong)"
                        :title="v.component"
                        >{{ v.component || '—' }}</span
                    >
                </span>
                <span
                    class="block font-mono text-xs text-muted truncate"
                    :title="v.url"
                    >{{ v.url }}<template v-if="v.only.length"> · only {{ v.only.join(', ') }}</template
                    ><template v-if="v.except.length"> · except {{ v.except.join(', ') }}</template
                    ><template v-if="v.message"> · {{ v.message }}</template></span
                >
            </span>
            <span
                class="col-start-2 @xl:col-start-auto flex flex-wrap @xl:flex-nowrap items-center gap-x-3 gap-y-1 whitespace-nowrap text-xs text-muted"
            >
                <span
                    v-if="errorList(v).length"
                    class="px-1.5 py-px rounded-md bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring) font-medium text-ld-2xs"
                    >{{ errorList(v).length }} {{ errorList(v).length === 1 ? 'error' : 'errors' }}</span
                >
                <span v-if="Object.keys(v.changes).length">{{ Object.keys(v.changes).length }} changed</span>
                <span v-if="v.httpStatus">{{ v.httpStatus }}</span>
                <span
                    v-if="v.ms"
                    class="font-mono tabular-nums"
                    >{{ v.ms }} ms</span
                >
                <span class="font-mono tabular-nums">{{ sizeOf(v.size) }}</span>
                <span class="font-mono tabular-nums text-faint">{{ time(v.at) }}</span>
            </span>
        </summary>
        <div class="grid grid-cols-1 @2xl:grid-cols-2 gap-3 px-3 sm:px-4 pb-3.5 @xl:pl-[3.125rem]">
            <div
                class="min-w-0 flex flex-col gap-3 font-mono text-xs leading-[1.7]"
                :class="plain ? 'py-1' : 'px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)'"
            >
                <section v-if="errorList(v).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Validation errors</h4>
                    <div
                        v-for="[field, message] in errorList(v)"
                        :key="field"
                        class="text-(--lens-error) break-all"
                    >
                        {{ field }}: {{ message }}
                    </div>
                </section>
                <section v-if="Object.keys(v.changes).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Changed</h4>
                    <div
                        v-for="(change, key) in v.changes"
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
                <section v-if="propRows(v).length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Props</h4>
                    <div
                        v-for="[key, size] in propRows(v)"
                        :key="key"
                        class="flex justify-between gap-3"
                    >
                        <span class="text-(--lens-strong) truncate">{{ key }}</span>
                        <span class="text-muted tabular-nums">{{ sizeOf(size) }}</span>
                    </div>
                </section>
                <section v-if="deferredList(v).length || v.merge.length">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Deferred & merge</h4>
                    <div
                        v-for="line in deferredList(v)"
                        :key="line"
                        class="break-all"
                    >
                        deferred {{ line }}
                    </div>
                    <div
                        v-if="v.merge.length"
                        class="break-all"
                    >
                        merge {{ v.merge.join(', ') }}
                    </div>
                </section>
                <section v-if="v.flags.length || v.version">
                    <h4 class="mb-1 font-sans text-xs font-medium text-muted">Visit</h4>
                    <div v-if="v.flags.length">{{ v.flags.join(', ') }}</div>
                    <div
                        v-if="v.version"
                        class="break-all"
                    >
                        version {{ v.version }}
                    </div>
                </section>
            </div>
            <div
                class="min-w-0 font-mono text-xs leading-[1.7]"
                :class="plain ? 'py-1' : 'px-3 py-2.5 rounded-lg border border-line bg-(--lens-inset)'"
            >
                <h4 class="mb-1 font-sans text-xs font-medium text-muted">Page props · {{ sizeOf(v.size) }}</h4>
                <VueJsonPretty
                    v-if="v.props !== null"
                    :data="v.props as any"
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
