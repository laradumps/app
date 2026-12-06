<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';

export type MenuItem = { label: string; run: () => void; danger?: boolean } | 'separator';

const props = defineProps<{ x: number; y: number; items: MenuItem[] }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const menu = ref<HTMLElement | null>(null);
const pos = ref({ left: props.x, top: props.y });

const pick = (item: Exclude<MenuItem, 'separator'>) => {
    emit('close');
    item.run();
};

const onOutside = (e: PointerEvent) => {
    if (menu.value && !e.composedPath().includes(menu.value)) emit('close');
};
const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    emit('close');
};

onMounted(async () => {
    window.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', () => emit('close'), { once: true });
    await nextTick();
    const rect = menu.value?.getBoundingClientRect();
    if (rect) {
        const offsetX = rect.left - props.x;
        const offsetY = rect.top - props.y;
        pos.value = {
            left: Math.max(4, Math.min(props.x, window.innerWidth - rect.width - 4)) - offsetX,
            top: Math.max(4, Math.min(props.y, window.innerHeight - rect.height - 4)) - offsetY
        };
    }
    menu.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
});
onUnmounted(() => {
    window.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('keydown', onKey, true);
});

const move = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = all.indexOf(e.target as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
};
</script>

<template>
    <div
        ref="menu"
        role="menu"
        class="fixed z-50 min-w-[13.75rem] max-w-[calc(100vw-0.5rem)] py-1 rounded-lg border border-(--lens-line-strong) bg-(--lens-popover) shadow-[0_12px_32px_rgba(0,0,0,0.45)] text-ld-md text-base-content"
        data-lens-part="context-menu"
        :style="{ left: `${pos.left}px`, top: `${pos.top}px` }"
        @keydown="move"
        @contextmenu.prevent
    >
        <template
            v-for="(item, i) in items"
            :key="i"
        >
            <div
                v-if="item === 'separator'"
                class="my-1 border-t border-line"
            ></div>
            <button
                v-else
                type="button"
                role="menuitem"
                class="block w-full px-3 py-1.5 text-left cursor-pointer outline-none hover:bg-(--lens-selected) focus:bg-(--lens-selected)"
                :class="item.danger ? 'text-error' : 'text-(--lens-strong)'"
                @click="pick(item)"
            >
                {{ item.label }}
            </button>
        </template>
    </div>
</template>
