<script setup lang="ts">
import { computed, ref } from 'vue';
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline';
import DumpValue from '@ui/dumps/DumpValue.vue';
import { Payload } from '@ui/types/Payload';

// Contract v5 `table`: {name, columns, rows}. With columns it is a grid; without, rows are [key, value] pairs.
const props = defineProps<{ payload: Payload }>();

const search = ref('');
const columns = computed<string[]>(() => props.payload.table?.columns ?? []);
const allRows = computed<unknown[][]>(() => props.payload.table?.rows ?? []);
const isGrid = computed(() => columns.value.length > 0);

const text = (cell: unknown): string =>
    typeof cell === 'object' && cell !== null ? JSON.stringify(cell) : String(cell ?? '');

const rows = computed(() => {
    const filter = search.value.trim().toLowerCase();
    if (!filter) return allRows.value;
    return allRows.value.filter((row) => row.some((cell) => text(cell).toLowerCase().includes(filter)));
});
</script>

<template>
    <div class="w-full flex flex-col gap-3">
        <div
            v-if="isGrid && allRows.length > 10"
            class="flex justify-end mt-1"
        >
            <label class="flex justify-end! input input-bordered input-sm gap-2 max-w-[18.75rem]">
                <input
                    v-model="search"
                    type="text"
                    class="grow text-base-content"
                    placeholder="Search"
                />
                <MagnifyingGlassIcon class="w-4 h-4 text-base" />
            </label>
        </div>

        <div
            class="overflow-x-auto border border-base-content/10 bg-base-100 dstable rounded-lg"
            :class="{ 'max-h-[26.8125rem]': isGrid }"
        >
            <table
                :id="`table-${payload.id}`"
                class="table table-sm w-full text-base-content mt-0!"
            >
                <thead
                    v-if="isGrid"
                    class="top-0 sticky z-10 bg-base-200 text-base-content/70"
                >
                    <tr class="text-xs">
                        <th
                            v-for="column in columns"
                            :key="column"
                            class="lowercase!"
                        >
                            {{ column }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="(row, index) in rows"
                        :key="index"
                    >
                        <template v-if="isGrid">
                            <td
                                v-for="(cell, c) in row"
                                :key="c"
                                class="whitespace-nowrap text-xs"
                            >
                                <DumpValue :value="cell" />
                            </td>
                        </template>
                        <template v-else>
                            <td class="text-xs p-2 font-semibold bg-base-200 w-32 align-top">{{ row[0] }}</td>
                            <td class="text-xs p-2 break-words"><DumpValue :value="row[1]" /></td>
                        </template>
                    </tr>
                </tbody>
                <tfoot
                    v-if="isGrid && allRows.length > 10"
                    class="sticky bottom-0 z-10 bg-base-200 text-base-content/70"
                >
                    <tr>
                        <td
                            colspan="999"
                            class="p-2 text-xs"
                        >
                            Total Records: {{ allRows.length }}
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    </div>
</template>
