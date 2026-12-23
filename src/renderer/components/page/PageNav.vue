<script lang="ts">
import type { Component } from 'vue';

export interface PageNavItem {
    id: string;
    label: string;
    icon: Component;
    separated?: boolean;
    parent?: string;
    leaves?: boolean;
    dimmed?: boolean;
    badge?: string;
    locked?: boolean;
}
</script>

<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon, LockClosedIcon } from '@heroicons/vue/24/outline';
import { closePages } from '@/composables/usePages';
import { appPlatform } from '../../../shared/platform';

defineProps<{
    items: PageNavItem[];
    modelValue: string | null;
    label: string;
}>();

defineEmits<{
    'update:modelValue': [id: string];
}>();

const isDarwin = appPlatform === 'darwin';
</script>

<template>
    <div class="ld-page-nav w-14 sm:w-[13rem] shrink-0 bg-base-200 flex flex-col select-none">
        <div
            class="h-10 shrink-0 flex items-center [-webkit-app-region:drag]"
            :class="isDarwin ? 'gap-1 pl-[5.35rem]' : 'gap-1.5 px-2.5'"
        >
            <button
                type="button"
                class="[-webkit-app-region:no-drag] grid place-items-center size-6 rounded-md text-base-content/60 hover:bg-base-content/8 hover:text-base-content cursor-pointer shrink-0 transition-colors"
                :aria-label="$t('menu.back')"
                :title="$t('menu.back')"
                data-testid="page-back"
                @click="closePages()"
            >
                <ChevronLeftIcon class="size-3.5" />
            </button>
            <span class="hidden sm:block text-ld-md font-semibold text-base-content truncate">{{ label }}</span>
        </div>
        <nav
            :aria-label="label"
            class="flex-1 px-2.5 py-2 overflow-y-auto flex flex-col gap-0.5"
        >
            <button
                v-for="item in items"
                :key="item.id"
                type="button"
                :aria-current="modelValue === item.id ? 'page' : undefined"
                :title="item.label"
                :data-testid="`page-nav-${item.id}`"
                :class="[
                    'relative w-full h-8 flex items-center justify-center sm:justify-start gap-2.5 px-2.5 rounded-[var(--radius-field,0.375rem)] text-left text-ld-md transition-colors cursor-pointer',
                    item.dimmed && 'opacity-45',
                    modelValue === item.id && !item.leaves
                        ? 'bg-base-content/10 text-base-content font-medium'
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
        </nav>
        <slot name="footer" />
    </div>
</template>
