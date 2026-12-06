<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/20/solid';
import { formatDuration, httpMethodText } from '@/components/laravel/profile/profileHelpers';

dayjs.extend(relativeTime);

type Item = {
    id: string;
    method: string | null;
    /** job, xhr, livewire or inertia; empty for a page load. */
    kind?: string;
    /** Jobs sit under the request that queued them. */
    depth?: number;
    label: string;
    date: string | dayjs.Dayjs | null;
    count: number;
    duration: number;
};

const props = defineProps<{ items: Item[]; countKey: string; variant?: 'default' | 'pill' }>();
const methodClass = (method?: string | null) =>
    ({ GET: 'text-info', POST: 'text-success', PUT: 'text-warning', PATCH: 'text-warning', DELETE: 'text-error' })[
        String(method ?? '').toUpperCase()
    ] ?? 'text-secondary';
const selected = defineModel<string | null>();

const uid = useId();
const open = ref(false);
const search = ref('');
const active = ref(0);
const rootRef = ref<HTMLElement | null>(null);
const triggerRef = ref<HTMLButtonElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const listRef = ref<HTMLElement | null>(null);

const position = computed(() => props.items.findIndex((item) => item.id === selected.value));
const current = computed(() => props.items[position.value] ?? null);

const filtered = computed(() => {
    const total = props.items.length;
    const query = search.value.trim().toLowerCase();
    return props.items
        .map((item, index) => ({ ...item, n: total - index }))
        .filter((item) => !query || `${item.method ?? ''} ${item.label}`.toLowerCase().includes(query));
});

watch(search, () => (active.value = 0));

const isSlow = (ms: number) => ms >= 100;

const step = (delta: number) => {
    const target = props.items[position.value + delta];
    if (target) selected.value = target.id;
};

const scrollToActive = () => listRef.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });

const toggle = async () => {
    open.value = !open.value;
    if (!open.value) return;
    search.value = '';
    await nextTick();
    active.value = Math.max(0, position.value);
    inputRef.value?.focus();
    scrollToActive();
};

const close = () => {
    open.value = false;
    triggerRef.value?.focus();
};

const choose = (id: string) => {
    selected.value = id;
    close();
};

const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = active.value + (e.key === 'ArrowDown' ? 1 : -1);
        active.value = Math.min(filtered.value.length - 1, Math.max(0, next));
        nextTick(scrollToActive);
    } else if (e.key === 'Enter' && filtered.value[active.value]) {
        choose(filtered.value[active.value].id);
    } else if (e.key === 'Escape') {
        e.stopPropagation();
        close();
    }
};

const onDocumentClick = (e: MouseEvent) => {
    if (open.value && rootRef.value && !e.composedPath().includes(rootRef.value)) open.value = false;
};

onMounted(() => document.addEventListener('click', onDocumentClick));
onUnmounted(() => document.removeEventListener('click', onDocumentClick));
</script>

<template>
    <div
        ref="rootRef"
        class="flex items-center min-w-0"
        :class="{ '-ml-1.5': variant !== 'pill' }"
    >
        <button
            v-if="variant === 'pill'"
            ref="triggerRef"
            type="button"
            aria-haspopup="listbox"
            :aria-expanded="open"
            class="flex items-center gap-2 h-7 px-2 min-w-0 max-w-[18.75rem] overflow-hidden rounded-md border border-base-content/15 text-xs cursor-pointer hover:bg-base-content/[0.06]"
            :class="open ? 'bg-base-content/[0.06]' : 'bg-base-100'"
            @click="toggle"
        >
            <span
                class="shrink-0 font-mono text-ld-xs"
                :class="current?.kind === 'job' ? 'text-secondary' : methodClass(current?.method)"
                >{{ current?.kind === 'job' ? 'JOB' : current?.method }}</span
            >
            <span class="truncate text-base-content/90">{{ current?.label }}</span>
            <span class="shrink-0 flex items-center gap-1 whitespace-nowrap tabular-nums text-base-content/55">
                <slot />
            </span>
            <ChevronDownIcon class="size-3 shrink-0 text-base-content/45" />
        </button>

        <template v-else>
            <button
                type="button"
                :aria-label="$t('switcher.previous')"
                :title="$t('switcher.previous')"
                :disabled="position >= items.length - 1"
                class="grid place-items-center w-6 h-7 shrink-0 rounded-md text-base-content/45 hover:bg-base-content/[0.06] hover:text-base-content cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                @click="step(1)"
            >
                <ChevronLeftIcon class="size-3.5" />
            </button>

            <button
                ref="triggerRef"
                type="button"
                aria-haspopup="listbox"
                :aria-expanded="open"
                class="flex items-center gap-2 h-7 px-1.5 min-w-0 rounded-md hover:bg-base-content/[0.06] cursor-pointer"
                :class="{ 'bg-base-content/[0.06]': open }"
                @click="toggle"
            >
                <span class="truncate text-ld-md font-semibold text-base-content/90">
                    {{ [current?.kind === 'job' ? 'job' : current?.method, current?.label].filter(Boolean).join(' ') }}
                </span>
                <span class="@max-md:hidden shrink-0 text-xs text-base-content/35 tabular-nums">
                    {{ items.length - position }}/{{ items.length }}
                </span>
            </button>

            <button
                type="button"
                :aria-label="$t('switcher.next')"
                :title="$t('switcher.next')"
                :disabled="position <= 0"
                class="grid place-items-center w-6 h-7 shrink-0 rounded-md text-base-content/45 hover:bg-base-content/[0.06] hover:text-base-content cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                @click="step(-1)"
            >
                <ChevronRightIcon class="size-3.5" />
            </button>

            <div
                class="flex items-center gap-2 shrink-0 pl-1 text-xs text-base-content/45 tabular-nums whitespace-nowrap"
            >
                <slot />
            </div>
        </template>

        <div
            v-if="open"
            data-ld-part="request-switcher"
            class="absolute left-2 top-full z-50 mt-1 flex flex-col w-[min(35rem,calc(100%-1rem))] p-1 rounded-lg border border-base-content/10 bg-base-200 shadow-lg"
            @keydown="onKeydown"
        >
            <label
                data-ld-part="search"
                class="flex items-center gap-2 h-8 px-2 mb-1 border-b border-base-content/10"
            >
                <span
                    aria-hidden="true"
                    class="font-mono text-primary"
                    >›</span
                >
                <input
                    ref="inputRef"
                    v-model="search"
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    :aria-controls="`${uid}-list`"
                    :aria-expanded="true"
                    :aria-activedescendant="filtered[active] ? `${uid}-${active}` : undefined"
                    class="grow min-w-0 bg-transparent text-xs outline-none placeholder:text-base-content/40"
                    :placeholder="$t('switcher.filter', { n: items.length })"
                />
            </label>

            <ul
                :id="`${uid}-list`"
                ref="listRef"
                role="listbox"
                class="max-h-[60vh] overflow-y-auto"
            >
                <li
                    v-for="(item, index) in filtered"
                    :id="`${uid}-${index}`"
                    :key="item.id"
                    role="option"
                    data-ld-part="request-row"
                    :data-active="index === active || undefined"
                    :aria-selected="item.id === selected"
                    class="px-2 py-1 rounded-md text-xs cursor-pointer"
                    :class="index === active ? 'bg-base-content/[0.07]' : ''"
                    :style="item.depth ? { paddingLeft: `${0.5 + item.depth}rem` } : undefined"
                    @mouseenter="active = index"
                    @click="choose(item.id)"
                >
                    <div class="flex items-baseline gap-2 min-w-0">
                        <span
                            v-if="item.depth"
                            aria-hidden="true"
                            class="-mr-1 font-mono text-base-content/30"
                            >└</span
                        >
                        <span
                            v-if="item.method"
                            class="shrink-0 font-mono text-ld-xs font-semibold"
                            :class="httpMethodText(item.method)"
                        >
                            {{ item.method }}
                        </span>
                        <span
                            v-if="item.kind"
                            class="shrink-0 font-mono text-ld-xs text-secondary"
                            data-ld-part="request-kind"
                            >{{ item.kind }}</span
                        >
                        <span
                            class="truncate"
                            :class="item.id === selected ? 'text-primary' : 'text-base-content/85'"
                            >{{ item.label }}</span
                        >
                        <span
                            class="ml-auto shrink-0 font-mono tabular-nums"
                            :class="isSlow(item.duration) ? 'text-warning' : 'text-base-content/60'"
                        >
                            {{ formatDuration(item.duration) }}
                        </span>
                    </div>
                    <div
                        class="flex items-center gap-1.5 mt-0.5 font-mono text-ld-2xs text-base-content/45 tabular-nums"
                    >
                        <span>#{{ item.n }}</span>
                        <template v-if="item.date">
                            <span aria-hidden="true">·</span>
                            <span :title="dayjs(item.date).fromNow()">{{ dayjs(item.date).format('HH:mm:ss') }}</span>
                        </template>
                        <span aria-hidden="true">·</span>
                        <span>{{ $t(countKey, item.count) }}</span>
                        <slot
                            name="flags"
                            :item="item"
                        />
                    </div>
                </li>
                <li
                    v-if="filtered.length === 0"
                    class="py-6 text-center text-xs text-base-content/40"
                >
                    {{ $t('no_records_found') }}
                </li>
            </ul>

            <p class="mt-1 px-2 text-ld-2xs text-base-content/35">{{ $t('switcher.hint') }}</p>
        </div>
    </div>
</template>
