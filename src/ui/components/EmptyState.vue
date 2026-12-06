<script setup lang="ts">
import { computed } from 'vue';
import { InboxIcon } from '@heroicons/vue/24/outline';
import { isKnownScreen } from '@ui/screens';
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

const EXAMPLES: Record<string, string> = {
    home: 'ds($value)',
    logs: "Log::info('Order shipped')",
    tail_logs: "Log::info('Order shipped')",
    mail: 'Mail::to($user)->send(new Welcome)',
    queries: "User::where('active', true)->get()",
    gate: "Gate::allows('update', $post)",
    commands: 'php artisan inspire',
    http: "Http::get('https://api.example.com')",
    profiler: 'ds()->profile(fn () => $report->build())'
};

const nativeSkin = useNativeSkin();
const MAC_TITLES: Record<string, string> = {
    mail: 'No Mail',
    queries: 'No Queries',
    logs: 'No Logs',
    tail_logs: 'No Log Lines',
    profiler: 'No Profiles',
    brain: 'No Workflows',
    http: 'No HTTP Requests',
    gate: 'No Gate Checks',
    commands: 'No Commands'
};
const macTitle = computed(() => (nativeSkin.value ? (MAC_TITLES[props.screen] ?? 'No Dumps') : ''));

const example = computed(
    () =>
        EXAMPLES[props.screen] ??
        (props.screen && !isKnownScreen(props.screen) ? `ds($value)->toScreen('${props.screen}')` : '')
);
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
