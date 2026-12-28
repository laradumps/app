<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import hljs from 'highlight.js/lib/core';
import { ChevronRightIcon, ArrowTopRightOnSquareIcon } from '@heroicons/vue/24/outline';
import type { CodeSnippet } from '@ui/types/Payload';
import type { IdeHandle } from '@ui/types/IdeHandle';
import type { LevelBucket } from '@ui/utils/logLevel';
import { generateLink } from '@ui/utils/ideHandler';
import {
    defaultActiveFrameIndex,
    frameMethodLabel,
    frameSnippetEntries,
    groupTraceFrames,
    hasExpandableSnippet,
    isVendorFrame,
    snippetHtml,
    splitFramePath
} from '@ui/utils/codeSnippet';
import { isViewer } from '../../shared/platform';

const props = defineProps<{
    codeSnippet: CodeSnippet[];
    ideHandle: IdeHandle;
    levelBucket?: LevelBucket;
    projectPath?: string;
}>();

const frames = computed(() => props.codeSnippet ?? []);

const initialOpenFrames = (list: CodeSnippet[]) => {
    const idx = defaultActiveFrameIndex(list);
    return idx === -1 ? new Set<number>() : new Set<number>([idx]);
};

const openFrames = ref<Set<number>>(initialOpenFrames(frames.value));
const openGroups = ref<Set<number>>(new Set());

watch(
    () => props.codeSnippet,
    (next) => {
        openFrames.value = initialOpenFrames(next ?? []);
        openGroups.value = new Set();
    }
);

const rows = computed(() => groupTraceFrames(frames.value, openGroups.value));

const effectiveProjectPath = computed(() => props.projectPath || props.ideHandle?.project_path || '');

const toggleGroup = (group: number) => {
    const next = new Set(openGroups.value);
    if (next.has(group)) {
        next.delete(group);
    } else {
        next.add(group);
    }
    openGroups.value = next;
};

const isFrameOpen = (index: number) => openFrames.value.has(index);

const toggleFrame = (index: number, frame: CodeSnippet) => {
    if (!hasExpandableSnippet(frame)) return;
    const next = new Set(openFrames.value);
    if (next.has(index)) {
        next.delete(index);
    } else {
        next.add(index);
    }
    openFrames.value = next;
};

const ideHref = (frame: CodeSnippet, line: string | number): string | undefined => {
    if (!frame.file || isViewer) return undefined;
    return generateLink({
        ...props.ideHandle,
        real_path: frame.file,
        line: String(line)
    });
};

const highlightPhp = (line: string): string =>
    snippetHtml(line, (text) => hljs.highlight(text, { language: 'php', ignoreIllegals: true }).value);

const activeLineClasses = computed(() => {
    if (props.levelBucket === 'error') {
        return {
            row: 'bg-error/[0.09] shadow-[inset_2px_0_0_var(--color-error)]',
            num: 'text-error font-semibold'
        };
    }
    if (props.levelBucket === 'warning') {
        return {
            row: 'bg-warning/[0.09] shadow-[inset_2px_0_0_var(--color-warning)]',
            num: 'text-warning font-semibold'
        };
    }
    return {
        row: 'bg-primary/[0.09] shadow-[inset_2px_0_0_var(--color-primary)]',
        num: 'text-primary font-semibold'
    };
});
</script>

<template>
    <div
        class="rounded-md border border-base-content/10 bg-base-100/75 overflow-hidden divide-y divide-base-content/[0.06]"
    >
        <div
            v-for="row in rows"
            :key="row.kind === 'frame' ? `frame-${row.index}` : `group-${row.group}`"
        >
            <button
                v-if="row.kind === 'vendor-group'"
                type="button"
                class="w-full flex items-center gap-2 px-2.5 h-7 text-ld-xs text-base-content/45 hover:text-base-content/75 hover:bg-base-content/[0.03] cursor-pointer select-none transition-colors text-left"
                @click.stop="toggleGroup(row.group)"
            >
                <ChevronRightIcon
                    class="size-3 shrink-0 transition-transform"
                    :class="{ 'rotate-90': row.open }"
                />
                <span>{{ $t(row.open ? 'trace.hide_vendor' : 'trace.vendor_frames', row.count) }}</span>
            </button>

            <template v-else>
                <div
                    :role="hasExpandableSnippet(row.frame) ? 'button' : undefined"
                    :tabindex="hasExpandableSnippet(row.frame) ? 0 : undefined"
                    :aria-expanded="hasExpandableSnippet(row.frame) ? isFrameOpen(row.index) : undefined"
                    class="group flex items-center gap-2 px-2.5 h-7 text-ld-xs select-none transition-colors"
                    :class="[
                        hasExpandableSnippet(row.frame) ? 'cursor-pointer' : '',
                        isFrameOpen(row.index) ? 'bg-base-content/[0.05]' : 'hover:bg-base-content/[0.03]'
                    ]"
                    :title="row.frame.file ? `${row.frame.file}:${row.frame.line}` : (row.frame.route ?? '')"
                    @click.stop="toggleFrame(row.index, row.frame)"
                    @keydown.enter.space.prevent="toggleFrame(row.index, row.frame)"
                >
                    <ChevronRightIcon
                        v-if="hasExpandableSnippet(row.frame)"
                        class="size-3 shrink-0 text-base-content/40 transition-transform"
                        :class="{ 'rotate-90': isFrameOpen(row.index) }"
                    />
                    <span
                        v-else
                        class="w-3 shrink-0 text-center text-base-content/25 select-none"
                        aria-hidden="true"
                        >·</span
                    >

                    <span
                        v-if="row.frame.file"
                        class="flex flex-1 min-w-0 font-mono"
                        :class="isVendorFrame(row.frame) ? 'text-base-content/45' : 'text-base-content/90'"
                    >
                        <span class="truncate min-w-0 opacity-60">{{
                            splitFramePath(row.frame.file, effectiveProjectPath).dir
                        }}</span>
                        <span
                            class="shrink-0 font-medium"
                            :class="
                                row.index === 0 && levelBucket === 'error' && !isVendorFrame(row.frame)
                                    ? 'text-error'
                                    : ''
                            "
                            >{{ splitFramePath(row.frame.file, effectiveProjectPath).base }}:{{ row.frame.line }}</span
                        >
                    </span>
                    <span
                        v-else
                        class="flex-1 truncate min-w-0 font-mono text-base-content/45"
                        >{{ row.frame.route }}</span
                    >

                    <span
                        v-if="frameMethodLabel(row.frame)"
                        class="max-w-[38%] pl-2 truncate font-mono text-ld-2xs text-base-content/40"
                        >{{ frameMethodLabel(row.frame) }}</span
                    >

                    <a
                        v-if="row.frame.file && !isViewer"
                        :href="ideHref(row.frame, row.frame.line)"
                        class="shrink-0 p-0.5 rounded text-base-content/35 opacity-0 group-hover:opacity-100 hover:text-base-content transition-opacity"
                        :title="`Open ${splitFramePath(row.frame.file, effectiveProjectPath).base}:${row.frame.line}`"
                        @click.stop
                    >
                        <ArrowTopRightOnSquareIcon class="size-3" />
                    </a>
                </div>

                <div
                    v-if="isFrameOpen(row.index) && hasExpandableSnippet(row.frame)"
                    class="border-t border-base-content/[0.08] bg-base-200/65 overflow-x-auto py-1"
                >
                    <div
                        v-for="entry in frameSnippetEntries(row.frame)"
                        :key="entry.lineNumber"
                        class="flex items-stretch min-w-max font-mono text-xs leading-[1.6] tabular-nums transition-colors"
                        :class="
                            Number(entry.lineNumber) === row.frame.line
                                ? activeLineClasses.row
                                : 'hover:bg-base-content/[0.035]'
                        "
                    >
                        <a
                            :href="ideHref(row.frame, entry.lineNumber)"
                            class="w-11 shrink-0 select-none text-right pr-2.5 py-0.5 border-r border-base-content/[0.06] text-ld-xs transition-colors hover:underline"
                            :class="
                                Number(entry.lineNumber) === row.frame.line
                                    ? activeLineClasses.num
                                    : 'text-base-content/35 hover:text-base-content/80'
                            "
                            :title="`Open line ${entry.lineNumber}`"
                            @click.stop
                            >{{ entry.lineNumber }}</a
                        >
                        <span
                            class="language-php hljs !bg-transparent !py-0.5 !px-3 whitespace-pre flex-1"
                            v-html="highlightPhp(entry.content)"
                        ></span>
                    </div>
                </div>
            </template>
        </div>
    </div>
</template>
