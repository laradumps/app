<script setup lang="ts">
import dayjs from 'dayjs';
import type { Payload } from '@ui/types/Payload';
import DumpDump from '@ui/dumps/DumpDump.vue';
import DumpGrouped from '@ui/dumps/DumpGrouped.vue';
import DumpItem from '@ui/dumps/DumpItem.vue';
import DumpLink from '@ui/dumps/DumpLink.vue';
import { varLabel } from '@ui/utils/helpers';

defineProps<{
    items: Payload[];
}>();

const label = (p: Payload): string => p.with_label?.label || '';
const name = (p: Payload): string | null => (p.type === 'dump' ? varLabel(p.dump?.variable_name) : null);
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
                class="px-4 py-2.5 border-b border-line text-xs"
                data-lens-part="dump"
            >
                <header class="flex items-center gap-2 min-w-0 mb-1">
                    <span
                        v-if="p.color && COLORS[p.color]"
                        class="size-1.5 shrink-0 rounded-full"
                        :class="COLORS[p.color]"
                    ></span>
                    <span
                        v-if="label(p)"
                        class="shrink-0 font-semibold text-base-content/85"
                        >{{ label(p) }}</span
                    >
                    <span
                        v-if="name(p)"
                        class="min-w-0 truncate font-mono font-semibold text-base-content/70"
                        :title="name(p) ?? ''"
                        >{{ name(p) }}</span
                    >
                    <DumpLink
                        v-if="p.ide_handle?.real_path"
                        :ide-handler="p.ide_handle"
                        :truncate="true"
                        class="min-w-0 font-mono text-muted hover:text-primary"
                    />
                    <span
                        class="ml-auto shrink-0 tabular-nums text-muted"
                        :title="dayjs(p.date_time).format('YYYY-MM-DD HH:mm:ss')"
                        >{{ dayjs(p.date_time).format('HH:mm:ss') }}</span
                    >
                </header>
                <DumpGrouped
                    v-if="p.type === 'dump_group'"
                    :payload="p"
                />
                <DumpDump
                    v-else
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
