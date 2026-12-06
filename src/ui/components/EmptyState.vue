<script setup lang="ts">
import { computed } from 'vue';
import { InboxIcon } from '@heroicons/vue/24/outline';
import { emptyExample, emptyMacTitle } from '@ui/empty-examples';
import { useNativeSkin } from '@ui/composables/useWindowsNative';

const props = withDefaults(
    defineProps<{
        title?: string;
        message?: string;
        screen?: string;
    }>(),
    {
        title: '',
        message: '',
        screen: ''
    }
);

const nativeSkin = useNativeSkin();
const macTitle = computed(() => (nativeSkin.value ? emptyMacTitle(props.screen) : ''));

const example = computed(() => emptyExample(props.screen));
</script>

<template>
    <div
        data-ld-part="empty"
        class="flex flex-col items-center justify-center gap-3 text-center select-none"
    >
        <div class="grid size-11 place-items-center rounded-xl bg-base-content/5 ring-1 ring-base-content/10">
            <InboxIcon class="size-5 text-base-content/40" />
        </div>
        <div class="space-y-1">
            <slot name="title">
                <h1 class="text-sm font-medium text-base-content/80">
                    {{ title || macTitle || $t('empty') }}
                </h1>
            </slot>
            <slot name="message">
                <p class="max-w-xs text-xs text-base-content/50">
                    {{ message || $t('empty_message') }}
                </p>
            </slot>
        </div>
        <slot>
            <code
                v-if="example"
                class="rounded-md bg-base-content/5 px-2 py-1 font-mono text-ld-xs text-base-content/60 ring-1 ring-base-content/10 select-text"
                >{{ example }}</code
            >
        </slot>
    </div>
</template>
