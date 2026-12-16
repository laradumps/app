<script setup lang="ts">
import dayjs from 'dayjs';
import { computed } from 'vue';
import { repeatBuckets, type RepeatInfo } from '@ui/utils/repeats';

const props = defineProps<{ repeat: RepeatInfo; last: Date | string | number; bar?: string }>();

const lastAt = computed(() => new Date(props.last).getTime());
const buckets = computed(() => repeatBuckets(props.repeat, lastAt.value));
const peak = computed(() => Math.max(1, ...buckets.value));
</script>

<template>
    <div
        data-ld-part="repeat-occurrences"
        class="min-w-0 px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80"
    >
        <div class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40 mb-2">
            {{ $t('repeats.title') }}
        </div>
        <dl class="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-0.5 m-0 font-mono text-xs tabular-nums">
            <dt class="text-base-content/45">{{ $t('repeats.times') }}</dt>
            <dd class="m-0">{{ repeat.count }}</dd>
            <dt class="text-base-content/45">{{ $t('repeats.first') }}</dt>
            <dd class="m-0">{{ dayjs(repeat.first).format('HH:mm:ss') }}</dd>
            <dt class="text-base-content/45">{{ $t('repeats.last') }}</dt>
            <dd class="m-0">{{ dayjs(lastAt).format('HH:mm:ss') }}</dd>
            <dt class="text-base-content/45">{{ $t('repeats.requests') }}</dt>
            <dd class="m-0">{{ repeat.requests }}</dd>
        </dl>
        <div
            class="flex items-end gap-0.5 h-7 mt-2.5"
            aria-hidden="true"
        >
            <i
                v-for="(value, index) in buckets"
                :key="index"
                class="flex-1 rounded-[1px]"
                :class="bar || 'bg-base-content/40'"
                :style="{ height: `${Math.max(7, (value / peak) * 100)}%`, opacity: value ? 1 : 0.35 }"
            ></i>
        </div>
        <div class="mt-2 text-ld-xs text-base-content/45">{{ $t('repeats.first_content') }}</div>
    </div>
</template>
