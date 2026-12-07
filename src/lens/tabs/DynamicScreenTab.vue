<script setup lang="ts">
import { computed, ref } from 'vue';
import DumpValue from '@ui/dumps/DumpValue.vue';
import LiveBlock from '../components/LiveBlock.vue';
import type { LiveColumn } from '../live';

export type DynamicBlock =
    | { kind: 'kv'; title: string | null; items: { key: string; value: unknown }[] }
    | {
          kind: 'table';
          title: string | null;
          columns: string[];
          rows: {
              cells: (string | number | boolean | null)[];
              badge: string | null;
              duration: number | null;
              detail: unknown;
          }[];
      }
    | {
          kind: 'timeline';
          title: string | null;
          entries: {
              label: string;
              tag: string | null;
              badge: string | null;
              ms: number | null;
              at: number | null;
              detail: unknown;
          }[];
      }
    | { kind: 'tree'; title: string | null; value: unknown }
    | {
          kind: 'live';
          title: string | null;
          event: string;
          path: string | null;
          columns: LiveColumn[];
          request: string | null;
      };

export type DynamicScreen = {
    id: string;
    label: string;
    icon: string | null;
    group?: string | null;
    count: number;
    blocks: DynamicBlock[];
};

const props = defineProps<{ screen: DynamicScreen }>();

const search = ref('');
const openDetail = ref<string | null>(null);

const VIEWS_VENDOR_COOKIE = 'laradumps_lens_views_vendor';
const readVendorCookie = () =>
    typeof document !== 'undefined' && document.cookie.split('; ').some((c) => c === `${VIEWS_VENDOR_COOKIE}=1`);
const viewScope = ref<'app' | 'vendor'>(readVendorCookie() ? 'vendor' : 'app');
const setViewScope = (scope: 'app' | 'vendor') => {
    viewScope.value = scope;
    if (typeof document !== 'undefined') {
        document.cookie = `${VIEWS_VENDOR_COOKIE}=${scope === 'vendor' ? '1' : '0'}; path=/; max-age=31536000; SameSite=Lax`;
    }
};

const isCompactKv = (items: Extract<DynamicBlock, { kind: 'kv' }>['items']) =>
    items.length > 1 &&
    items.every((item) => item.value === null || (typeof item.value !== 'object' && String(item.value).length <= 36));
const isVendorRow = (cells: (string | number | boolean | null)[]) => {
    const path = String(cells[1] ?? '');
    return path.startsWith('vendor/') || path.includes('/vendor/');
};

const toggleDetail = (key: string) => {
    openDetail.value = openDetail.value === key ? null : key;
};

const badgeClass = (badge: string | null) =>
    badge === 'error'
        ? 'bg-(--lens-error-soft) text-(--lens-error) ring-(--lens-error-ring)'
        : badge === 'warning'
          ? 'bg-(--lens-warn-soft) text-(--lens-warn) ring-(--lens-warn-ring)'
          : badge === 'success'
            ? 'bg-(--lens-post-soft) text-(--lens-post) ring-(--lens-post-ring)'
            : badge === 'info'
              ? 'bg-(--lens-get-soft) text-(--lens-get) ring-(--lens-get-ring)'
              : 'bg-(--lens-raised) text-muted ring-line';

const msLabel = (ms: number | null) =>
    ms === null ? '' : ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms < 10 ? ms.toFixed(2) : Math.round(ms)}ms`;

const filteredRows = (rows: Extract<DynamicBlock, { kind: 'table' }>['rows']) => {
    let list = rows;
    if (props.screen.id === 'views') {
        list = list.filter((row) => (viewScope.value === 'vendor' ? isVendorRow(row.cells) : !isVendorRow(row.cells)));
    }
    const q = search.value.trim().toLowerCase();
    if (!q) return list;
    return list.filter((row) =>
        row.cells.some((c) =>
            String(c ?? '')
                .toLowerCase()
                .includes(q)
        )
    );
};

const vendorHint = computed(() => {
    if (props.screen.id !== 'views' || viewScope.value !== 'vendor') return false;
    return !props.screen.blocks.some((b) => b.kind === 'table' && b.rows.some((r) => isVendorRow(r.cells)));
});

const filteredEntries = (entries: Extract<DynamicBlock, { kind: 'timeline' }>['entries']) => {
    const q = search.value.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.label.toLowerCase().includes(q) || (e.tag ?? '').toLowerCase().includes(q));
};

const hasSearchable = computed(() =>
    props.screen.blocks.some(
        (b) => (b.kind === 'table' && b.rows.length > 0) || (b.kind === 'timeline' && b.entries.length > 0)
    )
);
</script>

<template>
    <div class="h-full overflow-auto text-ld-md">
        <div
            v-if="hasSearchable || screen.id === 'views'"
            class="sticky top-0 z-10 flex flex-wrap items-center gap-2 px-3 sm:px-3.5 py-2 border-b border-line bg-(--lens-inset)"
        >
            <input
                v-if="hasSearchable"
                v-model="search"
                type="search"
                class="h-7 w-full sm:w-64 px-2.5 rounded-md border border-(--lens-line-strong) bg-base-100 text-xs text-(--lens-strong) placeholder:text-faint outline-none focus:border-(--lens-accent)"
                :placeholder="`Filter ${screen.label}…`"
            />
            <div
                v-if="screen.id === 'views'"
                class="sm:ml-auto inline-flex items-center gap-0.5 p-0.5 rounded-md border border-line bg-base-100 shrink-0"
                role="group"
                aria-label="View source"
            >
                <button
                    type="button"
                    class="px-2.5 py-0.5 rounded-xs text-ld-xs font-medium cursor-pointer transition-colors"
                    :class="
                        viewScope === 'app'
                            ? 'bg-base-200 text-(--lens-strong) ring-1 ring-(--lens-line-strong)'
                            : 'text-muted hover:text-(--lens-strong)'
                    "
                    @click="setViewScope('app')"
                >
                    App
                </button>
                <button
                    type="button"
                    class="px-2.5 py-0.5 rounded-xs text-ld-xs font-medium cursor-pointer transition-colors"
                    :class="
                        viewScope === 'vendor'
                            ? 'bg-base-200 text-(--lens-strong) ring-1 ring-(--lens-line-strong)'
                            : 'text-muted hover:text-(--lens-strong)'
                    "
                    @click="setViewScope('vendor')"
                >
                    Vendor
                </button>
            </div>
        </div>
        <p
            v-if="vendorHint"
            class="px-3 sm:px-3.5 py-2 text-xs text-muted border-b border-line"
        >
            Vendor views are off by default. Reload the page to capture vendor views.
        </p>

        <div class="p-3 sm:p-4 space-y-4">
            <template
                v-for="(block, bIndex) in screen.blocks"
                :key="bIndex"
            >
                <LiveBlock
                    v-if="block.kind === 'live'"
                    :block="block"
                />

                <section
                    v-else-if="block.kind === 'kv'"
                    class="rounded-lg border border-line bg-(--lens-inset) overflow-hidden"
                >
                    <div
                        v-if="block.title"
                        class="px-3 py-1.5 border-b border-line text-xs font-medium text-muted"
                    >
                        {{ block.title }}
                    </div>
                    <div
                        v-if="isCompactKv(block.items)"
                        class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-(--lens-divider) gap-px"
                    >
                        <div
                            v-for="(item, i) in block.items"
                            :key="i"
                            class="px-3 py-2 bg-(--lens-inset)"
                        >
                            <div class="text-ld-xs text-muted truncate">{{ item.key }}</div>
                            <div
                                class="mt-0.5 text-sm font-semibold font-mono text-(--lens-strong) tabular-nums truncate"
                            >
                                {{ item.value ?? '—' }}
                            </div>
                        </div>
                    </div>
                    <dl
                        v-else
                        class="divide-y divide-(--lens-divider)"
                    >
                        <div
                            v-for="(item, i) in block.items"
                            :key="i"
                            class="grid grid-cols-1 sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] gap-0.5 sm:gap-3 px-3 py-1.5 text-xs items-start"
                        >
                            <dt class="font-medium text-muted truncate">{{ item.key }}</dt>
                            <dd class="min-w-0 break-words font-mono text-(--lens-strong)">
                                <DumpValue
                                    v-if="item.value !== null && typeof item.value === 'object'"
                                    :value="item.value"
                                />
                                <span v-else>{{ item.value ?? '—' }}</span>
                            </dd>
                        </div>
                    </dl>
                </section>

                <section
                    v-else-if="block.kind === 'table'"
                    class="rounded-lg border border-line bg-(--lens-inset) overflow-hidden"
                >
                    <div
                        v-if="block.title"
                        class="px-3 py-1.5 border-b border-line text-xs font-medium text-muted"
                    >
                        {{ block.title }}
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs border-collapse">
                            <thead
                                v-if="block.columns.length"
                                class="border-b border-(--lens-line-strong) text-ld-xs font-medium text-muted"
                            >
                                <tr>
                                    <th
                                        v-for="(col, cIndex) in block.columns"
                                        :key="cIndex"
                                        class="px-3 py-2"
                                    >
                                        {{ col }}
                                    </th>
                                    <th class="px-3 py-2 text-right w-20"></th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-(--lens-divider)">
                                <template
                                    v-for="(row, rIndex) in filteredRows(block.rows)"
                                    :key="rIndex"
                                >
                                    <tr
                                        class="hover:bg-(--lens-raised)/50"
                                        :class="{ 'cursor-pointer': row.detail !== null }"
                                        @click="row.detail !== null && toggleDetail(`t-${bIndex}-${rIndex}`)"
                                    >
                                        <td
                                            v-for="(cell, cIndex) in row.cells"
                                            :key="cIndex"
                                            class="px-3 py-1.5 font-mono text-(--lens-strong) break-all"
                                        >
                                            <span
                                                v-if="cIndex === 0 && row.badge"
                                                class="inline-flex items-center px-1.5 py-px rounded-md ring-1 ring-inset font-sans text-ld-2xs font-medium mr-1.5"
                                                :class="badgeClass(row.badge)"
                                                >{{ row.badge }}</span
                                            >
                                            {{ cell ?? '—' }}
                                        </td>
                                        <td
                                            class="px-3 py-1.5 text-right font-mono text-muted tabular-nums whitespace-nowrap"
                                        >
                                            <span v-if="row.duration !== null">{{ msLabel(row.duration) }}</span>
                                            <span
                                                v-if="row.detail !== null"
                                                class="ms-1.5 text-ld-2xs text-faint"
                                                >{{ openDetail === `t-${bIndex}-${rIndex}` ? '▾' : '▸' }}</span
                                            >
                                        </td>
                                    </tr>
                                    <tr v-if="row.detail !== null && openDetail === `t-${bIndex}-${rIndex}`">
                                        <td
                                            :colspan="Math.max(block.columns.length, row.cells.length) + 1"
                                            class="px-3 py-2 bg-base-100/60"
                                        >
                                            <DumpValue :value="row.detail" />
                                        </td>
                                    </tr>
                                </template>
                            </tbody>
                        </table>
                    </div>
                </section>

                <section
                    v-else-if="block.kind === 'timeline'"
                    class="rounded-lg border border-line bg-(--lens-inset) overflow-hidden"
                >
                    <div
                        v-if="block.title"
                        class="px-3 py-1.5 border-b border-line text-xs font-medium text-muted"
                    >
                        {{ block.title }}
                    </div>
                    <div class="divide-y divide-(--lens-divider)">
                        <div
                            v-for="(entry, eIndex) in filteredEntries(block.entries)"
                            :key="eIndex"
                            class="px-3 py-2 text-xs"
                        >
                            <div
                                class="flex items-center gap-2"
                                :class="{ 'cursor-pointer': entry.detail !== null }"
                                @click="entry.detail !== null && toggleDetail(`tl-${bIndex}-${eIndex}`)"
                            >
                                <span
                                    v-if="entry.badge"
                                    class="inline-flex items-center px-1.5 py-px rounded-md ring-1 ring-inset text-ld-2xs font-medium shrink-0"
                                    :class="badgeClass(entry.badge)"
                                    >{{ entry.tag || entry.badge }}</span
                                >
                                <span
                                    v-else-if="entry.tag"
                                    class="inline-flex items-center px-1.5 py-px rounded-md ring-1 ring-inset ring-line bg-(--lens-raised) text-muted text-ld-2xs font-medium shrink-0"
                                    >{{ entry.tag }}</span
                                >
                                <span class="min-w-0 flex-1 font-mono text-(--lens-strong) truncate">{{
                                    entry.label
                                }}</span>
                                <span
                                    v-if="entry.ms !== null"
                                    class="font-mono text-muted tabular-nums shrink-0"
                                    >+{{ msLabel(entry.ms) }}</span
                                >
                            </div>
                            <div
                                v-if="entry.detail !== null && openDetail === `tl-${bIndex}-${eIndex}`"
                                class="mt-2 pt-2 border-t border-(--lens-divider)"
                            >
                                <DumpValue :value="entry.detail" />
                            </div>
                        </div>
                    </div>
                </section>

                <section
                    v-else-if="block.kind === 'tree'"
                    class="rounded-lg border border-line bg-(--lens-inset) overflow-hidden"
                >
                    <div
                        v-if="block.title"
                        class="px-3 py-1.5 border-b border-line text-xs font-medium text-muted"
                    >
                        {{ block.title }}
                    </div>
                    <div class="p-3">
                        <DumpValue :value="block.value" />
                    </div>
                </section>
            </template>
        </div>
    </div>
</template>
