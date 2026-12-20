<script setup lang="ts">
import { computed } from 'vue';
import { CheckIcon } from '@heroicons/vue/20/solid';

/**
 * One theme as a tiny app window. A built-in theme paints itself through `data-theme`; a store theme passes its
 * checked colors, and any color it lacks falls back to the theme around it.
 */
const props = defineProps<{
    name: string;
    dataTheme?: string;
    colors?: Record<string, string>;
    active?: boolean;
    badge?: string;
    busy?: boolean;
    title?: string;
    label: string;
}>();

defineEmits<{ pick: [] }>();

const style = computed(() => {
    const c = (name: string) => props.colors?.[`--color-${name}`] ?? `var(--color-${name})`;
    const content = c('base-content');
    return {
        bg: c('base-100'),
        side: c('base-200'),
        primary: c('primary'),
        text: content,
        muted: `color-mix(in oklab, ${content} 22%, transparent)`
    };
});

const halves = computed(() => (props.dataTheme === 'system' ? ['laradumps-light', 'laradumps'] : [props.dataTheme]));
</script>

<template>
    <li class="group flex flex-col gap-2">
        <button
            type="button"
            class="relative flex h-20 overflow-hidden rounded-lg border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="
                active ? 'border-primary ring-2 ring-primary/30' : 'border-base-content/10 hover:border-base-content/25'
            "
            :title="title"
            :aria-label="label"
            :aria-pressed="active"
            :disabled="busy"
            @click="$emit('pick')"
        >
            <span
                v-for="half in halves"
                :key="half ?? 'store'"
                :data-theme="half"
                aria-hidden="true"
                class="flex min-w-0 flex-1"
                :style="{ background: style.bg }"
            >
                <span
                    class="flex w-1/4 flex-col gap-1.5 p-2"
                    :style="{ background: style.side }"
                >
                    <span
                        class="h-1.5 rounded-sm"
                        :style="{ background: style.primary }"
                    ></span>
                    <span
                        v-for="row in 2"
                        :key="row"
                        class="h-1.5 rounded-sm"
                        :style="{ background: style.muted }"
                    ></span>
                </span>
                <span class="flex flex-1 flex-col gap-1.5 p-2.5">
                    <span
                        class="h-1.5 w-3/4 rounded-sm"
                        :style="{ background: style.text }"
                    ></span>
                    <span
                        class="h-1.5 w-1/2 rounded-sm"
                        :style="{ background: style.muted }"
                    ></span>
                </span>
            </span>
            <span
                v-if="badge"
                aria-hidden="true"
                class="absolute right-1.5 top-1.5 rounded px-1 text-ld-2xs font-semibold leading-4 text-[#fdbe16] bg-black/60"
                >{{ badge }}</span
            >
            <span
                v-if="busy"
                class="absolute inset-0 grid place-items-center bg-base-100/60"
            >
                <span class="loading loading-spinner loading-sm"></span>
            </span>
        </button>

        <div class="flex min-h-6 items-center gap-1 px-0.5">
            <CheckIcon
                v-if="active"
                class="size-3.5 shrink-0 text-primary"
                aria-hidden="true"
            />
            <p
                class="min-w-0 flex-1 truncate text-ld-md"
                :class="active ? 'font-medium' : 'text-base-content/80'"
            >
                {{ name }}
            </p>
            <slot />
        </div>
    </li>
</template>
