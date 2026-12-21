<script setup lang="ts">
import { computed } from 'vue';
import { ClipboardDocumentIcon } from '@heroicons/vue/24/outline';
import { exampleTokens } from '@ui/empty-examples';
import { useCopy } from '@/composables/useCopy';

const props = defineProps<{ code: string; big?: boolean }>();
const copy = useCopy();
const tokens = computed(() => exampleTokens(props.code));
</script>

<template>
    <div
        class="flex items-center gap-2.5 rounded-field border border-base-content/12 bg-base-100 font-mono"
        :class="big ? 'py-3 pl-4 pr-2.5 text-lg' : 'py-1 pl-3 pr-1 text-xs'"
    >
        <span class="min-w-0 flex-1 select-text [overflow-wrap:anywhere]"
            ><span
                v-for="(token, index) in tokens"
                :key="index"
                :class="
                    token.string
                        ? 'text-[color-mix(in_oklab,var(--color-success)_70%,var(--color-base-content))]'
                        : undefined
                "
                >{{ token.text }}</span
            ></span
        >
        <button
            type="button"
            class="btn btn-sm font-sans"
            @click="copy(code)"
        >
            <ClipboardDocumentIcon class="size-4" />
            {{ $t('onboarding.copy') }}
        </button>
    </div>
</template>
