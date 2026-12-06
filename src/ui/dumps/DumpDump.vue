<script setup lang="ts">
import { computed } from 'vue';
import { Payload } from '@ui/types/Payload';

const props = defineProps<{
    payload: Payload;
}>();

const isExplainPlan = computed(() => {
    return (
        props.payload.dump?.variable_type === 'string' &&
        props.payload.with_label?.label?.toLowerCase().includes('explain')
    );
});

const formattedDump = computed(() => {
    if (isExplainPlan.value && props.payload.dump?.variable_type === 'string') {
        return props.payload.dump?.dump
            .replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;')
            .replace(/\n/g, '<br>')
            .replace(/->/g, '→');
    }
    return props.payload.dump?.dump;
});

const rawDumpContent = computed(() => {
    return props.payload.dump?.dump === null ? 'null' : props.payload.dump?.dump;
});
</script>

<template>
    <div class="flex items-center gap-2">
        <div class="sf-dump-inline flex-1">
            <div
                v-show="payload.dump?.dump !== ''"
                class="text-base-content break-all"
            >
                <template v-if="isExplainPlan">
                    <span
                        v-safe-html="formattedDump"
                        style="white-space: pre-line; font-family: var(--font-mono, monospace); line-height: 1.5"
                    ></span>
                </template>

                <template v-else>
                    <span
                        v-if="payload.dump?.variable_type === 'string'"
                        style="white-space: pre-line"
                        class="font-semibold"
                        >{{ payload.dump?.dump }}</span
                    >
                    <span
                        v-else
                        v-safe-html="rawDumpContent"
                    ></span>
                </template>
            </div>
        </div>
        <slot name="label"></slot>
    </div>
</template>
