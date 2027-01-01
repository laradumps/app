<script setup lang="ts">
import { Payload } from '@ui/types/Payload';
import { IdeHandle } from '@ui/types/IdeHandle';
import DumpLink from '@ui/dumps/DumpLink.vue';
import { varLabel } from '@ui/utils/helpers';
import { LIT } from '@ui/utils/scopeVars';

const props = defineProps<{
    payload: Payload;
    pointed?: string | null;
}>();

const ideHandlerForItem = (line: number): IdeHandle => ({
    ...props.payload.ide_handle,
    line: String(line)
});
</script>

<template>
    <div class="flex flex-col w-full gap-4">
        <div
            v-for="(item, index) in payload.dump_group?.items"
            :key="index"
            class="flex flex-col"
        >
            <!-- variable name + ide link on the same row -->
            <div class="flex items-center gap-2 min-w-0 mb-0.5">
                <span
                    class="min-w-0 truncate font-mono text-[0.78rem] font-semibold text-base-content/70"
                    :class="LIT"
                    :data-lit="pointed === item.name || undefined"
                    :title="varLabel(item.name) ?? item.name"
                    >{{ varLabel(item.name) ?? item.name }}</span
                >
                <!-- Every item shares the header's file: only the line tells them apart. -->
                <DumpLink
                    :ide-handler="ideHandlerForItem(item.line)"
                    :label="`line ${item.line}`"
                    :truncate="true"
                    class="min-w-0 text-[0.65rem] opacity-50 hover:opacity-100 transition-opacity"
                />
            </div>

            <!-- dump tree -->
            <div class="sf-dump-inline pl-3 border-l-2 border-base-content/10">
                <span v-safe-html="item.dump" />
            </div>
        </div>
    </div>
</template>
