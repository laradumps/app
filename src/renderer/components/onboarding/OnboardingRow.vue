<script setup lang="ts">
import type { Component } from 'vue';
import { CheckIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import type { ItemStatus } from '@/store/onboarding';

defineProps<{ icon: Component; title: string; status?: ItemStatus; statusText?: string; mono?: boolean }>();

const TEXT: Record<ItemStatus, string> = {
    idle: 'text-base-content/60',
    running: 'text-base-content/60',
    ok: 'text-success',
    failed: 'text-error',
    warning: 'text-warning'
};

const BADGE: Partial<Record<ItemStatus, { icon: Component; class: string }>> = {
    ok: { icon: CheckIcon, class: 'bg-success/15 text-success' },
    failed: { icon: XMarkIcon, class: 'bg-error/15 text-error' },
    warning: { icon: ExclamationTriangleIcon, class: 'bg-warning/15 text-warning' }
};
</script>

<template>
    <div class="grid grid-cols-[2.125rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-3">
        <span class="grid size-8.5 place-items-center rounded-lg bg-base-content/7 text-base-content/80">
            <component
                :is="icon"
                class="size-4.5"
                aria-hidden="true"
            />
        </span>
        <div class="min-w-0">
            <b class="block truncate font-semibold">{{ title }}</b>
            <span
                v-if="statusText"
                class="block truncate text-xs"
                :class="[TEXT[status ?? 'idle'], { 'font-mono': mono }]"
                :title="statusText"
                >{{ statusText }}</span
            >
            <div
                v-if="$slots.hint"
                class="text-xs text-base-content/60"
            >
                <slot name="hint" />
            </div>
        </div>
        <div class="flex justify-end">
            <slot name="end">
                <span
                    v-if="status === 'running'"
                    class="loading loading-spinner loading-sm text-primary"
                    role="img"
                    :aria-label="$t('onboarding.in_progress')"
                ></span>
                <span
                    v-else-if="status && BADGE[status]"
                    class="grid size-6.5 place-items-center rounded-full"
                    :class="BADGE[status]!.class"
                >
                    <component
                        :is="BADGE[status]!.icon"
                        class="size-4"
                        aria-hidden="true"
                    />
                </span>
            </slot>
        </div>
        <div
            v-if="$slots.default"
            class="col-span-2 col-start-2 mt-2 min-w-0 text-xs text-base-content/70"
        >
            <slot />
        </div>
    </div>
</template>
