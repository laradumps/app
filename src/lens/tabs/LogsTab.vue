<script setup lang="ts">
import { ref } from 'vue';
import { levelClasses } from '@ui/utils/logLevel';
import type { RequestRecord } from '../request-tree';
import { hasDump, logTime, type LensLog } from '../records';

const props = defineProps<{ logs: LensLog[]; requests: RequestRecord[] }>();

const copiedLog = ref<string | null>(null);
const copyLog = async (log: LensLog) => {
    const req = props.requests.find((r) => r.id === log.request_id);
    const ex = log.exception;
    const text = [
        `[${log.level.toUpperCase()}] ${log.message}`,
        req ? `${req.method} ${req.path} (${req.status})${log.at ? ` at ${new Date(log.at * 1000).toISOString()}` : ''}` : '',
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
    <div class="h-full overflow-auto">
        <details
            v-for="log in logs"
            :key="log.id"
            class="border-b border-line text-xs"
        >
            <summary class="flex items-start gap-2 px-3 py-1.5 cursor-pointer hover:bg-base-200">
                <span
                    class="mt-1 w-1.5 h-1.5 shrink-0 rounded-full"
                    :class="levelClasses(log.level).dot"
                ></span>
                <span
                    class="w-16 shrink-0 uppercase font-semibold"
                    :class="levelClasses(log.level).text"
                    >{{ log.level }}</span
                >
                <span class="min-w-0 flex-1">
                    <span class="block font-mono break-all">{{ log.message }}</span>
                    <span
                        v-if="log.exception"
                        class="block text-muted font-mono truncate"
                        :title="`${log.exception.class} in ${log.exception.file}:${log.exception.line}`"
                        >{{ log.exception.file }}:{{ log.exception.line }}</span
                    >
                </span>
                <span class="shrink-0 text-muted tabular-nums">{{ logTime(log.at) }}</span>
                <button
                    type="button"
                    class="shrink-0 px-2 rounded border border-line bg-base-200 hover:border-primary"
                    title="Copy message, request, location and the 5 latest frames"
                    @click.stop.prevent="copyLog(log)"
                >
                    {{ copiedLog === log.id ? 'Copied' : 'Copy' }}
                </button>
            </summary>
            <div class="pr-3 pb-2 pl-22 space-y-2">
                <div v-if="log.exception">
                    <div class="font-semibold">{{ log.exception.class }}</div>
                    <ol class="font-mono text-muted">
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
    </div>
</template>
