<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { signed, type Baseline, type Comparison } from './compare';

const props = defineProps<{
    canSave: boolean;
    baseline: Baseline | null;
    isBaselineRun: boolean;
    comparison: Comparison | null;
    upward: boolean;
    routeKey?: string | null;
    defaultName?: string;
}>();

const emit = defineEmits<{
    (e: 'save', name: string): void;
    (e: 'rename', name: string): void;
    (e: 'remove'): void;
    (e: 'compare'): void;
}>();

const open = ref(false);
const name = ref('');
const wrapper = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);

const isExisting = computed(() => Boolean(props.baseline && props.isBaselineRun));

watch(
    () => props.baseline?.name,
    (value) => {
        if (value) name.value = value;
    },
    { immediate: true }
);

const chip = computed(() => {
    const cmp = props.comparison;
    if (!cmp) return null;
    const parts = [
        cmp.queries ? `${signed(cmp.queries)} ${Math.abs(cmp.queries) === 1 ? 'query' : 'queries'}` : 'same queries'
    ];
    if (cmp.nPlusOne < 0) parts.push('N+1 fixed');
    if (cmp.showTime) parts.push(signed(cmp.run.duration_ms - cmp.baseline.duration_ms, ' ms'));
    return { parts, cold: cmp.cold, newNPlusOne: cmp.newNPlusOne.length > 0, verdict: cmp.verdict };
});

const chipClass = computed(() =>
    chip.value?.verdict === 'worse'
        ? 'border-error/50 bg-error/10 text-error'
        : chip.value?.verdict === 'better'
          ? 'border-(--lens-post)/45 bg-(--lens-post)/10 text-(--lens-post)'
          : 'border-(--lens-line-strong) text-muted'
);

const openPopover = () => {
    if (open.value) {
        open.value = false;
        return;
    }
    name.value = isExisting.value ? (props.baseline?.name ?? '') : props.defaultName || props.routeKey || '';
    open.value = true;
    nextTick(() => {
        inputRef.value?.focus();
        inputRef.value?.select();
    });
};

const cancel = () => {
    open.value = false;
};

const submit = () => {
    const trimmed = name.value.trim();
    if (isExisting.value && props.baseline) {
        if (trimmed && trimmed !== props.baseline.name) emit('rename', trimmed);
    } else {
        emit('save', trimmed);
    }
    open.value = false;
};

const remove = () => {
    emit('remove');
    open.value = false;
};

const onOutside = (e: PointerEvent) => {
    if (wrapper.value && !e.composedPath().includes(wrapper.value)) cancel();
};
watch(open, (isOpen) => {
    if (isOpen) window.addEventListener('pointerdown', onOutside, true);
    else window.removeEventListener('pointerdown', onOutside, true);
});
onUnmounted(() => window.removeEventListener('pointerdown', onOutside, true));
</script>

<template>
    <div
        ref="wrapper"
        class="relative"
    >
        <button
            v-if="chip"
            type="button"
            class="flex items-center gap-1.5 px-2 py-1 rounded-md border text-ld-xs font-medium cursor-pointer whitespace-nowrap"
            :class="chipClass"
            data-lens-part="compare-chip"
            :title="`Compared with ${baseline?.name}${chip.cold ? ' (time measured after reload)' : ''}. Open Compare.`"
            @click="emit('compare')"
        >
            <span class="hidden xl:inline text-base-content">vs {{ baseline?.name }}</span>
            <span
                v-for="part in chip.parts"
                :key="part"
                >{{ part }}</span
            >
            <span
                v-if="chip.newNPlusOne"
                class="px-1 rounded bg-(--lens-error-soft) text-(--lens-error) ring-1 ring-inset ring-(--lens-error-ring) text-ld-2xs font-semibold"
                >N+1</span
            >
        </button>
        <button
            v-else-if="isExisting && baseline"
            type="button"
            class="w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-md text-(--lens-accent-text) cursor-pointer hover:bg-(--lens-raised)"
            data-lens-part="baseline-button"
            :title="`Baseline: ${baseline.name}`"
            :aria-label="`Baseline: ${baseline.name}`"
            :aria-expanded="open"
            @click="openPopover"
        >
            <svg
                class="w-[0.9375rem] h-[0.9375rem] shrink-0"
                viewBox="0 0 24 24"
                fill="currentColor"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
            >
                <path d="M6 3h12v18l-6-4-6 4z" />
            </svg>
        </button>
        <button
            v-else-if="canSave"
            type="button"
            class="w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-md text-muted cursor-pointer hover:bg-(--lens-raised) hover:text-(--lens-strong)"
            data-lens-part="save-baseline"
            title="Save this run as a baseline"
            aria-label="Save baseline"
            :aria-expanded="open"
            @click="openPopover"
        >
            <svg
                class="w-[0.9375rem] h-[0.9375rem] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
            >
                <path d="M6 3h12v18l-6-4-6 4z" />
            </svg>
        </button>

        <div
            v-if="open"
            role="dialog"
            aria-label="Baseline"
            class="absolute right-0 z-40 w-[min(17rem,calc(100vw-1rem))] flex flex-col rounded-lg border border-(--lens-line-strong) bg-(--lens-popover) shadow-lg text-xs text-base-content"
            :class="upward ? 'bottom-[calc(100%+0.375rem)]' : 'top-[calc(100%+0.375rem)]'"
            data-lens-part="baseline-popover"
            @keydown.esc.stop="cancel"
        >
            <div class="flex items-center justify-between gap-2 px-3 py-2 border-b border-line">
                <div class="flex items-center gap-1.5 min-w-0">
                    <svg
                        class="w-3 h-3 shrink-0 text-(--lens-accent-text)"
                        viewBox="0 0 24 24"
                        :fill="isExisting ? 'currentColor' : 'none'"
                        stroke="currentColor"
                        stroke-width="2"
                        aria-hidden="true"
                    >
                        <path d="M6 3h12v18l-6-4-6 4z" />
                    </svg>
                    <strong class="font-semibold text-(--lens-strong)">{{
                        isExisting ? 'Baseline' : 'Save baseline'
                    }}</strong>
                </div>
                <span class="font-mono text-ld-xs text-muted truncate">{{ baseline?.key || routeKey }}</span>
            </div>

            <div class="flex flex-col gap-2 px-3 py-2.5">
                <input
                    ref="inputRef"
                    v-model="name"
                    maxlength="60"
                    placeholder="Baseline name (e.g. main)"
                    aria-label="Baseline name"
                    class="h-7 px-2 rounded-md border border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong) text-xs outline-none focus:border-(--lens-accent)"
                    @keydown.enter="submit"
                />
                <div
                    v-if="isExisting && baseline"
                    class="text-ld-xs text-muted font-mono truncate"
                >
                    {{ baseline.queries }}q · {{ Math.round(baseline.duration_ms) }}ms<template
                        v-if="baseline.n_plus_one"
                    >
                        · {{ baseline.n_plus_one }} N+1</template
                    >
                </div>
            </div>

            <div class="flex items-center justify-end gap-1.5 px-3 py-2 border-t border-line">
                <button
                    v-if="isExisting"
                    type="button"
                    class="mr-auto px-2 py-1 rounded-md text-(--lens-error) hover:bg-(--lens-error-soft) text-ld-xs font-medium cursor-pointer"
                    @click="remove"
                >
                    Remove
                </button>
                <button
                    type="button"
                    class="px-2.5 py-1 rounded-md border border-(--lens-line-strong) text-muted hover:text-(--lens-strong) text-ld-xs font-medium cursor-pointer"
                    @click="cancel"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    class="px-2.5 py-1 rounded-md bg-(--lens-accent) text-(--lens-accent-content) text-ld-xs font-semibold cursor-pointer"
                    @click="submit"
                >
                    Save
                </button>
            </div>
        </div>
    </div>
</template>
