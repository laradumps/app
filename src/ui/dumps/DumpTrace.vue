<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import CodeSnippet from '@ui/dumps/CodeSnippet.vue';
import { useCurrentProject } from '@ui/stores/current-project';
import { Payload } from '@ui/types/Payload';
import { isVendorFrame, splitFramePath, traceCaller } from '@ui/utils/codeSnippet';
import { isScopeDump, scopeCount, shownVars } from '@ui/utils/scopeVars';

const props = defineProps<{
    payload: Payload;
}>();

const pointed = defineModel<string | null>('pointed');

const currentProject = useCurrentProject();
const open = ref(false);

const frames = computed(() => props.payload.code_snippet ?? []);
const isCard = computed(() => props.payload.type === 'trace');
const appFrames = computed(() => frames.value.filter((frame) => !isVendorFrame(frame)).length);
const caller = computed(() => traceCaller(frames.value));
const isScope = computed(() => isScopeDump(props.payload));
</script>

<template>
    <div
        class="min-w-0 font-sans text-base-content"
        data-ld-part="trace"
    >
        <div
            v-if="isCard"
            class="flex flex-wrap items-baseline gap-x-2 mb-2 text-xs"
        >
            <span class="font-semibold">{{ $t('trace.title') }}</span>
            <span class="text-base-content/55">{{
                $t('trace.summary', { total: frames.length, app: appFrames })
            }}</span>
        </div>
        <button
            v-else
            type="button"
            class="w-full h-7 px-2.5 flex items-center gap-2 rounded-md border border-base-content/10 text-ld-xs text-left text-base-content/70 hover:bg-base-content/[0.05] hover:text-base-content cursor-pointer transition-colors"
            :aria-expanded="open"
            @click.stop="open = !open"
        >
            <ChevronRightIcon
                class="size-3 shrink-0 text-base-content/40 transition-transform"
                :class="{ 'rotate-90': open }"
            />
            <span class="shrink-0">{{
                $t(
                    caller
                        ? 'trace.called_from'
                        : isScope
                          ? 'trace.scope_code'
                          : frames.length === 1 && frames[0].vars
                            ? 'trace.scope'
                            : 'trace.stack'
                )
            }}</span>
            <span
                v-if="caller"
                class="min-w-0 truncate font-mono font-medium text-base-content/90"
                :title="`${caller.file}:${caller.line}`"
                >{{ splitFramePath(caller.file).base }}:{{ caller.line }}</span
            >
            <span
                v-if="!isScope"
                class="ml-auto shrink-0 tabular-nums text-base-content/45"
                >{{
                    frames.length === 1 && frames[0].vars
                        ? $t('trace.variables', scopeCount(frames[0]).total)
                        : $t('trace.frames', frames.length)
                }}</span
            >
        </button>
        <CodeSnippet
            v-if="isCard || open"
            v-model:pointed="pointed"
            :class="{ 'mt-1.5': !isCard }"
            :code-snippet="frames"
            :ide-handle="payload.ide_handle"
            :project-path="currentProject.projectInfo?.path"
            :shown="shownVars(payload)"
        />
    </div>
</template>
