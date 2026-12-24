<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/vue/24/outline';
import type { Log } from '@/store/logs';
import CodeSnippetPanel from '@/components/laravel/CodeSnippet.vue';
import { BUCKET_DOT, showOrigin } from '@/components/laravel/logRow';
import { copyLogToMarkdown } from '@/utils/logToMarkdown';
import DumpLink from '@ui/dumps/DumpLink.vue';
import DumpQuery from '@ui/dumps/DumpQuery.vue';
import RepeatOccurrences from '@ui/repeats/RepeatOccurrences.vue';
import { useCurrentProject } from '@ui/stores/current-project';
import { isDumpTree } from '@ui/utils/dumpTree';
import { levelBucket } from '@ui/utils/logLevel';

const props = defineProps<{ log: Log }>();
const tab = defineModel<'context' | 'request'>('tab');

const currentProjectStore = useCurrentProject();

const isEmptyTree = (context: any) =>
    isDumpTree(context) && context.ld !== null && (context.ld as any).t === 'a' && !(context.ld as any).n;
const rawContext = computed<any>(() => (Array.isArray(props.log.context) ? props.log.context[0] : props.log.context));
const context = computed(() => (rawContext.value && !isEmptyTree(rawContext.value) ? rawContext.value : null));

const request = computed<any>(() => props.log.requests);
const hasRequest = computed(() => {
    const { headers, body, routeContext } = request.value ?? {};
    return Boolean(
        request.value && (headers || body || Object.keys(routeContext || {}).length > 0 || props.log.queries?.length)
    );
});
const requestRows = computed(() => {
    const { headers, routeContext } = request.value ?? {};
    const route = [
        ['route', routeContext?.routeName],
        ['controller', routeContext?.controller],
        ['middleware', routeContext?.middleware]
    ].filter(([, value]) => value);
    return [
        { title: 'Routing', shown: Object.keys(routeContext || {}).length > 0, rows: route },
        { title: 'Headers', shown: Object.keys(headers || {}).length > 0, rows: Object.entries(headers || {}) }
    ].filter((section) => section.shown);
});

const hasDetails = computed(() => Boolean(context.value || hasRequest.value));
const activeTab = computed(() => tab.value ?? (!context.value && hasRequest.value ? 'request' : 'context'));

const copied = ref(false);
const copyToMarkdown = async () => {
    try {
        await copyLogToMarkdown(props.log);
        copied.value = true;
        setTimeout(() => (copied.value = false), 2000);
    } catch (error) {
        console.error('Failed to copy:', error);
    }
};
</script>

<template>
    <div class="px-3.5 pt-0.5 pb-3.5 flex flex-col gap-2.5">
        <div
            class="grid gap-2.5"
            :class="
                log.repeat || hasDetails ? 'grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]' : 'grid-cols-1'
            "
        >
            <div class="min-w-0 overflow-hidden px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80">
                <div class="flex items-center justify-between gap-2 mb-2">
                    <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                        >Message &amp; Stack Trace</span
                    >
                    <DumpLink
                        v-if="showOrigin(log)"
                        :ide-handler="log.ide_handle"
                        truncate
                        :max-length="32"
                        class="font-mono text-ld-xs text-info hover:underline"
                    />
                </div>

                <div
                    class="font-mono text-xs leading-[1.55] font-semibold text-base-content whitespace-pre-wrap break-words"
                    v-text="log.message"
                ></div>

                <CodeSnippetPanel
                    v-if="log.code_snippet?.length"
                    :key="log.log_id"
                    class="mt-2.5"
                    :code-snippet="log.code_snippet"
                    :ide-handle="log.ide_handle"
                    :level-bucket="levelBucket(log.level)"
                    :project-path="currentProjectStore.projectInfo?.path"
                />
            </div>

            <div
                v-if="log.repeat || hasDetails"
                class="min-w-0 flex flex-col gap-2.5"
            >
                <RepeatOccurrences
                    v-if="log.repeat"
                    :repeat="log.repeat"
                    :last="log.created_at"
                    :bar="BUCKET_DOT[levelBucket(log.level)]"
                />
                <div
                    v-if="hasDetails"
                    class="min-w-0 max-h-80 overflow-auto px-3 py-2.5 rounded-lg border border-base-content/10 bg-base-200/80"
                >
                    <div class="flex items-center justify-between gap-2 mb-2">
                        <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                            >Details</span
                        >
                        <div class="flex items-center gap-1">
                            <button
                                v-if="context"
                                type="button"
                                class="px-2 py-0.5 rounded-ld-sm border text-ld-xs font-medium cursor-pointer transition-colors"
                                :class="
                                    activeTab === 'context'
                                        ? 'border-base-content/20 bg-base-content/10 text-base-content'
                                        : 'border-base-content/10 text-base-content/55 hover:text-base-content'
                                "
                                @click="tab = 'context'"
                            >
                                {{ $t('tail_log.context') }}
                            </button>
                            <button
                                v-if="hasRequest"
                                type="button"
                                class="px-2 py-0.5 rounded-ld-sm border text-ld-xs font-medium cursor-pointer transition-colors"
                                :class="
                                    activeTab === 'request'
                                        ? 'border-base-content/20 bg-base-content/10 text-base-content'
                                        : 'border-base-content/10 text-base-content/55 hover:text-base-content'
                                "
                                @click="tab = 'request'"
                            >
                                Request
                            </button>
                        </div>
                    </div>

                    <div
                        v-if="activeTab === 'context' && context"
                        class="text-xs font-mono"
                        :aria-label="$t('tail_log.context')"
                    >
                        <div v-safe-html="context"></div>
                    </div>

                    <div
                        v-else-if="activeTab === 'request' && hasRequest"
                        class="space-y-3 text-xs"
                    >
                        <div
                            v-for="section in requestRows"
                            :key="section.title"
                            class="space-y-1"
                        >
                            <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40">{{
                                section.title
                            }}</span>
                            <div class="space-y-1 font-mono text-ld-xs">
                                <div
                                    v-for="[name, value] in section.rows"
                                    :key="name"
                                    class="flex justify-between gap-2 px-2 py-1 rounded bg-base-content/[0.04]"
                                >
                                    <span class="text-base-content/45 shrink-0">{{ name }}</span>
                                    <span class="text-base-content text-right break-all">{{ value }}</span>
                                </div>
                            </div>
                        </div>

                        <div
                            v-if="log.requests.body"
                            class="space-y-1"
                        >
                            <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                >Body</span
                            >
                            <pre
                                class="overflow-x-auto rounded bg-base-content/[0.04] px-2.5 py-1.5 font-mono text-ld-xs text-base-content"
                            ><code>{{ log.requests.body }}</code></pre>
                        </div>

                        <div
                            v-if="log.queries && log.queries.length > 0"
                            class="space-y-1.5"
                        >
                            <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/40"
                                >Queries</span
                            >
                            <div
                                v-for="(query, queryIndex) in log.queries"
                                :key="queryIndex"
                                class="rounded bg-base-content/[0.04] p-2"
                            >
                                <DumpQuery :query="query" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div
            v-if="log.code_snippet?.length && !isEmptyTree(rawContext)"
            class="flex items-center justify-end"
        >
            <button
                type="button"
                class="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-ld-sm border border-base-content/15 bg-base-content/[0.04] text-ld-xs font-medium text-base-content/80 hover:bg-base-content/10 hover:text-base-content cursor-pointer transition-colors"
                @click="copyToMarkdown()"
            >
                <CheckIcon
                    v-if="copied"
                    class="size-3 text-success"
                />
                <ClipboardDocumentIcon
                    v-else
                    class="size-3"
                />
                <span>{{ copied ? 'Copied!' : $t('copy_to_markdown') }}</span>
            </button>
        </div>
    </div>
</template>
