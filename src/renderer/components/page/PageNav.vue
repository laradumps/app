<script lang="ts">
import type { Component } from 'vue';

export interface PageNavItem {
    id: string;
    label: string;
    icon: Component;
    /** Starts a new group: a divider goes above it. */
    separated?: boolean;
    /** Sub item: its parent label is shown once above the first one. */
    parent?: string;
    /** Leads to another page: a chevron instead of the selected state. */
    leaves?: boolean;
    dimmed?: boolean;
    badge?: string;
    locked?: boolean;
}
</script>

<script setup lang="ts">
import { ChevronRightIcon, LockClosedIcon } from '@heroicons/vue/24/outline';

/** Left menu of a page (Settings, Cloud). The footer slot sits at its foot (who is signed in). */
defineProps<{
    items: PageNavItem[];
    modelValue: string | null;
    label: string;
}>();

defineEmits<{
    'update:modelValue': [id: string];
}>();
</script>

<template>
    <div
        class="ld-page-nav w-14 sm:w-[12.5rem] shrink-0 border-r border-base-content/10 bg-base-200 flex flex-col select-none"
    >
        <nav
            :aria-label="label"
            class="flex-1 px-2.5 py-2.5 overflow-y-auto flex flex-col gap-0.5"
        >
            <template
                v-for="(item, index) in items"
                :key="item.id"
            >
                <div
                    v-if="item.separated"
                    aria-hidden="true"
                    class="mx-2 my-2 h-px bg-base-content/8"
                ></div>
                <p
                    v-if="item.parent && items[index - 1]?.parent !== item.parent"
                    class="hidden sm:block px-2 pt-1 pb-0.5 text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45"
                >
                    {{ item.parent }}
                </p>
                <button
                    type="button"
                    :aria-current="modelValue === item.id ? 'page' : undefined"
                    :title="item.label"
                    :data-testid="`page-nav-${item.id}`"
                    :class="[
                        'relative w-full h-7 flex items-center justify-center sm:justify-start gap-2 px-2 rounded-md text-left text-ld-md transition-colors cursor-pointer',
                        item.parent && 'sm:pl-4',
                        item.dimmed && 'opacity-45',
                        modelValue === item.id && !item.leaves
                            ? 'bg-base-content/12 text-base-content font-medium'
                            : 'text-base-content/65 hover:bg-base-content/6 hover:text-base-content'
                    ]"
                    @click="$emit('update:modelValue', item.id)"
                >
                    <component
                        :is="item.icon"
                        class="size-4 shrink-0 opacity-75"
                    />
                    <span class="sr-only sm:not-sr-only sm:truncate sm:flex-1">{{ item.label }}</span>
                    <span
                        v-if="item.locked || item.badge"
                        class="hidden sm:inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[10px] leading-none text-base-content/55 bg-base-content/6 shrink-0"
                    >
                        <LockClosedIcon
                            v-if="item.locked"
                            class="size-2.5 shrink-0"
                        />
                        <span v-if="item.badge">{{ item.badge }}</span>
                    </span>
                    <ChevronRightIcon
                        v-if="item.leaves"
                        class="hidden sm:block size-3.5 shrink-0 opacity-50"
                    />
                </button>
            </template>
        </nav>
        <slot name="footer" />
    </div>
</template>
