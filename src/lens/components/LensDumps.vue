<script setup lang="ts">
import { ref } from 'vue';
import dayjs from 'dayjs';
import { useI18n } from 'vue-i18n';
import type { Payload } from '@ui/types/Payload';
import DumpDump from '@ui/dumps/DumpDump.vue';
import DumpGrouped from '@ui/dumps/DumpGrouped.vue';
import DumpItem from '@ui/dumps/DumpItem.vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import DumpTrace from '@ui/dumps/DumpTrace.vue';
import { varLabel } from '@ui/utils/helpers';
import { LIT, isScopeDump } from '@ui/utils/scopeVars';
import CopyForAi from './CopyForAi.vue';

defineProps<{
    items: Payload[];
}>();

const pointed = ref<Record<string, string | null>>({});

const label = (p: Payload): string => p.with_label?.label || '';
const { t } = useI18n({ useScope: 'global' });
const name = (p: Payload): string | null => {
    if (isScopeDump(p)) return t('trace.scope');
    return p.type === 'dump' ? varLabel(p.dump?.variable_name) : null;
};
const COLORS: Record<string, string> = { red: 'bg-error', orange: 'bg-warning', blue: 'bg-info', green: 'bg-success' };
</script>

<template>
    <div class="flex flex-col">
        <template
            v-for="p in items"
            :key="p.id"
        >
            <section
                v-if="p.type === 'dump' || p.type === 'dump_group'"
                class="px-3 sm:px-4 py-2.5 border-b border-line text-xs"
                data-lens-part="dump"
            >
                <header class="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 min-w-0 mb-1.5">
                    <span
                        v-if="p.color && COLORS[p.color]"
                        class="size-1.5 shrink-0 rounded-full"
                        :class="COLORS[p.color]"
                    ></span>
                    <span
                        v-if="label(p)"
                        class="shrink-0 font-semibold text-(--lens-strong)"
                        >{{ label(p) }}</span
                    >
                    <span
                        v-if="name(p)"
                        class="min-w-0 truncate font-mono font-semibold text-base-content/80"
                        :class="LIT"
                        :data-lit="pointed[p.id] === name(p) || undefined"
                        :title="name(p) ?? ''"
                        >{{ name(p) }}</span
                    >
                    <DumpLink
                        v-if="p.ide_handle?.real_path"
                        :ide-handler="p.ide_handle"
                        :truncate="true"
                        class="min-w-0 font-mono text-muted hover:text-(--lens-link)"
                    />
                    <span
                        class="ml-auto shrink-0 font-mono tabular-nums text-faint"
                        :title="dayjs(p.date_time).format('YYYY-MM-DD HH:mm:ss')"
                        >{{ dayjs(p.date_time).format('HH:mm:ss') }}</span
                    >
                    <CopyForAi
                        class="shrink-0 px-1.5 py-0.5 rounded-md border border-line bg-(--lens-inset) text-ld-xs text-muted hover:text-(--lens-strong) cursor-pointer"
                        :request-id="String(p.request_id ?? '')"
                        :item="{ id: String(p.id), kind: 'dump', title: name(p) || label(p) || 'dump' }"
                    />
                </header>
                <DumpGrouped
                    v-if="p.type === 'dump_group'"
                    :payload="p"
                    :pointed="pointed[p.id]"
                />
                <DumpDump
                    v-else
                    :payload="p"
                    :pointed="pointed[p.id]"
                />
                <DumpTrace
                    v-if="p.code_snippet?.length"
                    v-model:pointed="pointed[p.id]"
                    class="mt-1.5"
                    :payload="p"
                />
            </section>
            <DumpItem
                v-else
                class="w-full text-sm"
                :payload="p"
                :show-time="true"
            />
        </template>
    </div>
</template>
