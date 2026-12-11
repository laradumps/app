<script setup lang="ts">
import { computed, ref } from 'vue';
import { levelClasses } from '@ui/utils/logLevel';
import type { RequestRecord } from '../request-tree';
import { hasDump, logTime, type LensLog } from '../records';
import CopyForAi from '../components/CopyForAi.vue';

const props = defineProps<{ logs: LensLog[]; requests: RequestRecord[] }>();

const search = ref('');
const levelFilter = ref<string | null>(null);
const levels = computed(() => [...new Set(props.logs.map((l) => l.level.toLowerCase()))]);
const shownLogs = computed(() => {
    const q = search.value.trim().toLowerCase();
    return props.logs.filter((log) => {
        if (levelFilter.value && log.level.toLowerCase() !== levelFilter.value) return false;
        if (!q) return true;
        return (
            log.message.toLowerCase().includes(q) ||
            log.level.toLowerCase().includes(q) ||
            (log.exception?.class.toLowerCase().includes(q) ?? false) ||
            (log.exception?.file.toLowerCase().includes(q) ?? false)
        );
    });
});

const aiItem = (log: LensLog) =>
    log.exception
        ? {
              id: log.id,
              kind: 'exception',
              title: `${log.exception.class} at ${log.exception.file}:${log.exception.line}`,
              detail: log.exception.trace
          }
        : { id: log.id, kind: 'log', title: log.level };

const copiedLog = ref<string | null>(null);
const copyLog = async (log: LensLog) => {
    const req = props.requests.find((r) => r.id === log.request_id);
    const ex = log.exception;
    const text = [
        `[${log.level.toUpperCase()}] ${log.message}`,
        req
            ? `${req.method} ${req.path} (${req.status})${log.at ? ` at ${new Date(log.at * 1000).toISOString()}` : ''}`
            : '',
        ex ? `${ex.class} in ${ex.file}:${ex.line}` : '',
        ...(ex?.trace ?? []).map((frame, i) => `#${i} ${frame}`)
    ]
        .filter(Boolean)
        .join('\n');
    try {
        await navigator.clipboard.writeText(text);
        copiedLog.value = log.id;
        setTimeout(() => (copiedLog.value = copiedLog.value === log.id ? null : copiedLog.value), 1500);
    } catch {}
};
</script>

<template>
    <div class="h-full flex flex-col text-ld-md">
        <div
            v-if="logs.length"
            class="shrink-0 flex flex-wrap items-center gap-1.5 px-3 sm:px-4 py-1.5 border-b border-line bg-(--lens-inset) text-xs"
        >
            <span class="font-mono text-(--lens-strong) font-medium tabular-nums mr-1">{{ shownLogs.length }}</span>
            <button
                v-for="lvl in levels"
                :key="lvl"
                type="button"
                class="px-2 py-0.5 rounded-md border text-ld-xs font-medium cursor-pointer transition-colors"
                :class="
                    levelFilter === lvl
                        ? 'border-(--lens-accent-ring) bg-(--lens-selected) text-(--lens-strong)'
                        : 'border-line text-muted hover:text-(--lens-strong)'
                "
                :aria-pressed="levelFilter === lvl"
                @click="levelFilter = levelFilter === lvl ? null : lvl"
            >
                {{ lvl }}
            </button>
            <input
                v-model="search"
                type="search"
                placeholder="Filter logs…"
                aria-label="Filter logs"
                class="w-full sm:w-44 sm:ml-auto h-7 px-2.5 rounded-md border border-(--lens-line-strong) bg-base-100 text-xs text-(--lens-strong) placeholder:text-faint outline-none focus:border-(--lens-accent)"
            />
        </div>
        <div class="flex-1 min-h-0 overflow-auto">
            <details
                v-for="log in shownLogs"
                :key="log.id"
                class="group border-b border-(--lens-divider) text-xs"
            >
                <summary
                    class="flex flex-wrap sm:flex-nowrap items-start gap-2 px-3 sm:px-4 py-2 cursor-pointer list-none hover:bg-(--lens-inset)"
                >
                    <span
                        class="mt-1.5 w-1.5 h-1.5 shrink-0 rounded-full"
                        :class="levelClasses(log.level).dot"
                    ></span>
                    <span
                        class="shrink-0 font-mono text-ld-xs font-medium"
                        :class="levelClasses(log.level).text"
                        >{{ log.level }}</span
                    >
                    <span class="min-w-0 flex-1 basis-full sm:basis-auto order-last sm:order-none">
                        <span class="block font-mono break-all text-(--lens-strong)">{{ log.message }}</span>
                        <span
                            v-if="log.exception"
                            class="block text-muted font-mono text-ld-xs truncate"
                            :title="`${log.exception.class} in ${log.exception.file}:${log.exception.line}`"
                            >{{ log.exception.file }}:{{ log.exception.line }}</span
                        >
                    </span>
                    <span class="ml-auto sm:ml-0 shrink-0 font-mono text-ld-xs text-faint tabular-nums">{{
                        logTime(log.at)
                    }}</span>
                    <button
                        type="button"
                        class="shrink-0 px-2 py-0.5 rounded-md border border-line bg-(--lens-inset) text-ld-xs text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong) cursor-pointer"
                        title="Copy log entry and trace"
                        @click.stop.prevent="copyLog(log)"
                    >
                        {{ copiedLog === log.id ? 'Copied' : 'Copy' }}
                    </button>
                    <CopyForAi
                        class="shrink-0 px-2 py-0.5 rounded-md border border-line bg-(--lens-inset) text-ld-xs text-muted hover:text-(--lens-strong) hover:border-(--lens-line-strong) cursor-pointer"
                        :request-id="log.request_id"
                        :item="aiItem(log)"
                    />
                    <span
                        class="shrink-0 text-faint transition-transform group-open:rotate-90"
                        aria-hidden="true"
                        >›</span
                    >
                </summary>
                <div class="pr-3 sm:pr-4 pb-2.5 pl-4 sm:pl-7 space-y-2">
                    <div v-if="log.exception">
                        <div class="font-medium text-(--lens-strong) mb-1">{{ log.exception.class }}</div>
                        <ol class="font-mono text-ld-xs text-muted space-y-0.5">
                            <li
                                v-for="(frame, i) in log.exception.trace"
                                :key="i"
                                class="break-all"
                            >
                                #{{ i }} {{ frame }}
                            </li>
                        </ol>
                    </div>
                    <div
                        v-if="hasDump(log.context)"
                        v-safe-html="log.context"
                    ></div>
                </div>
            </details>
            <p
                v-if="logs.length && !shownLogs.length"
                class="px-4 py-6 text-center text-xs text-muted"
            >
                No logs match the current filter.
            </p>
        </div>
    </div>
</template>
