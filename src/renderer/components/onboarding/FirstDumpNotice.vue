<script setup lang="ts">
import { CheckIcon } from '@heroicons/vue/24/outline';
import { useOnboardingStore } from '@/store/onboarding';

const onboarding = useOnboardingStore();
</script>

<template>
    <div
        role="status"
        class="sticky top-2 z-10 mx-3.5 my-2 flex shrink-0 items-center gap-3 rounded-lg border border-success/30 bg-[color-mix(in_oklab,var(--color-success)_10%,var(--color-base-100))] px-3 py-2.5 text-sm shadow-sm"
    >
        <span class="grid size-6.5 shrink-0 place-items-center rounded-full bg-success/15 text-success">
            <CheckIcon
                class="size-4"
                aria-hidden="true"
            />
        </span>
        <div class="min-w-0 flex-1">
            <b class="font-semibold">{{ $t('onboarding.done.title') }}</b>
            <p class="text-xs text-base-content/70">
                {{ $t(onboarding.kind === 'laravel' ? 'onboarding.done.laravel' : 'onboarding.done.php') }}
            </p>
        </div>
        <button
            type="button"
            class="btn btn-sm"
            @click="onboarding.celebrating = false"
        >
            {{ $t('onboarding.close') }}
        </button>
    </div>
</template>
