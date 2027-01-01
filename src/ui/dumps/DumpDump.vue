<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Payload } from '@ui/types/Payload';
import { isScopeDump, shownVars } from '@ui/utils/scopeVars';

const props = defineProps<{
    payload: Payload;
    pointed?: string | null;
}>();

const isExplainPlan = computed(() => {
    return (
        props.payload.dump?.variable_type === 'string' &&
        props.payload.with_label?.label?.toLowerCase().includes('explain')
    );
});

const treeRows = computed(() => (isScopeDump(props.payload) ? 'whole' : undefined));

const treeRef = ref<HTMLElement | null>(null);
watch(
    () => props.pointed,
    (name) => {
        if (!isScopeDump(props.payload)) return;
        const rows = treeRef.value?.querySelector('.ld-children')?.children;
        shownVars(props.payload).forEach((shown, i) => rows?.[i]?.toggleAttribute('data-lit', shown === name));
    }
);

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
                class="text-base-content wrap-anywhere"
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
                        class="font-normal whitespace-pre-wrap [tab-size:4]"
                        >{{ payload.dump?.dump }}</span
                    >
                    <span
                        v-else
                        ref="treeRef"
                        v-safe-html:[treeRows]="rawDumpContent"
                        class="[&_[data-lit]]:bg-primary/25"
                    ></span>
                </template>
            </div>
        </div>
        <slot name="label"></slot>
    </div>
</template>
