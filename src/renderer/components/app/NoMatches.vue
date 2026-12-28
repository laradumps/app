<script setup lang="ts">
import { computed } from 'vue';
import { useColorStore } from '@ui/stores/colors';
import { useGlobalSearchStore } from '@ui/stores/global-search';

const emit = defineEmits<{ (e: 'clear'): void }>();

const searchStore = useGlobalSearchStore();
const colorStore = useColorStore();
const term = computed(() => searchStore.search.trim());

const clear = () => {
    searchStore.clear();
    colorStore.colors = [];
    emit('clear');
};
</script>

<template>
    <div
        data-ld-part="no-matches"
        role="status"
        class="flex size-full min-h-[14rem] flex-col items-center justify-center px-6 pb-8 text-center"
    >
        <h1 class="max-w-full truncate text-[15px] font-medium text-base-content/75">
            {{ term ? $t('no_matches.search', { term }) : $t('no_matches.filter') }}
        </h1>
        <p class="mt-1 text-[13px] leading-5 text-base-content/60">{{ $t('no_matches.hint') }}</p>
        <button
            type="button"
            class="btn btn-sm mt-4"
            @click="clear"
        >
            {{ $t('no_matches.clear') }}
        </button>
    </div>
</template>
