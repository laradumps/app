<script setup lang="ts">
import { ref, computed, watch, useSlots, Fragment, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { CheckIcon } from '@heroicons/vue/20/solid';

const props = defineProps({
    modelValue: [String, Number],
    placeholder: [String]
});

const emit = defineEmits(['update:modelValue', 'change']);

const slots = useSlots();
const open = ref(false);
const dropUp = ref(false);
const maxH = ref(448);
const rootRef = ref<HTMLElement | null>(null);

type Opt = { value: string | number; label: string; disabled: boolean; badge?: string; fontFamily?: string };

const textOf = (children: any): string => {
    if (children == null) return '';
    if (typeof children === 'string' || typeof children === 'number') return String(children);
    if (Array.isArray(children)) return children.map(textOf).join('');
    if (typeof children === 'object' && 'children' in children) return textOf(children.children);
    return '';
};

const flatten = (nodes: any[], acc: Opt[]) => {
    for (const node of nodes ?? []) {
        if (!node || typeof node !== 'object') continue;
        if (node.type === Fragment || Array.isArray(node.children)) {
            flatten(Array.isArray(node.children) ? node.children : [], acc);
            continue;
        }
        if (node.type === 'option') {
            const value = node.props?.value ?? '';
            const disabled = node.props ? 'disabled' in node.props : false;
            if (value === '') continue;
            acc.push({
                value,
                label: textOf(node.children).trim(),
                disabled,
                badge: node.props?.['data-badge'],
                fontFamily: node.props?.['data-font']
            });
        }
    }
};

const options = computed<Opt[]>(() => {
    const acc: Opt[] = [];
    flatten(slots.default ? slots.default() : [], acc);
    return acc;
});

const selectedLabel = computed(() => {
    const match = options.value.find((o) => String(o.value) === String(props.modelValue));
    return match ? match.label : (props.placeholder ?? '');
});

const hasValue = computed(() => options.value.some((o) => String(o.value) === String(props.modelValue)));

const reposition = () => {
    const trigger = rootRef.value?.querySelector('button');
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const below = window.innerHeight - rect.bottom - margin;
    const above = rect.top - margin;
    dropUp.value = below < 200 && above > below;
    maxH.value = Math.max(120, Math.min(448, dropUp.value ? above : below));
};

const choose = (opt: Opt) => {
    if (opt.disabled) return;
    emit('update:modelValue', opt.value);
    emit('change', opt.value);
    open.value = false;
};

const toggle = async () => {
    open.value = !open.value;
    if (open.value) {
        await nextTick();
        reposition();
    }
};

const onDocClick = (e: MouseEvent) => {
    if (open.value && rootRef.value && !rootRef.value.contains(e.target as Node)) open.value = false;
};
const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') open.value = false;
};
const onReflow = () => {
    if (open.value) reposition();
};

onMounted(() => {
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
});
onBeforeUnmount(() => {
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onReflow);
    window.removeEventListener('scroll', onReflow, true);
});

watch(
    () => props.modelValue,
    () => {}
);
</script>

<template>
    <div
        ref="rootRef"
        class="dropdown dropdown-end w-full"
        :class="{ 'dropdown-open': open, 'dropdown-top': dropUp }"
    >
        <button
            type="button"
            @click="toggle"
            class="select select-bordered select-sm w-full text-left flex items-center justify-between gap-2 cursor-pointer focus:outline-none"
            :class="{ 'text-base-content/50': !hasValue }"
        >
            <span class="truncate">{{ selectedLabel }}</span>
        </button>
        <ul
            v-show="open"
            :style="{ maxHeight: maxH + 'px' }"
            class="dropdown-content menu z-[400] p-1 min-w-full w-max max-w-72 flex-nowrap overflow-y-auto overflow-x-hidden rounded-lg border border-base-content/12 bg-base-100 shadow-xl"
            :class="dropUp ? 'mb-1.5' : 'mt-1.5'"
        >
            <li
                v-for="opt in options"
                :key="String(opt.value)"
            >
                <a
                    @click="choose(opt)"
                    :style="opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined"
                    :class="{
                        'bg-base-content/10 text-base-content font-medium': String(opt.value) === String(modelValue),
                        'pointer-events-none opacity-40': opt.disabled
                    }"
                    class="flex items-center gap-2 rounded-md px-2.5 py-1.5 whitespace-nowrap"
                >
                    <CheckIcon
                        class="size-3.5 shrink-0 transition-opacity"
                        :class="String(opt.value) === String(modelValue) ? 'text-primary opacity-100' : 'opacity-0'"
                    />
                    <span class="flex-1">{{ opt.label }}</span>
                    <span
                        v-if="opt.badge"
                        class="ms-2 shrink-0 rounded bg-base-content/[0.07] px-1.5 py-0.5 font-sans text-[10px] font-normal text-base-content/55"
                        >{{ opt.badge }}</span
                    >
                </a>
            </li>
        </ul>
    </div>
</template>
