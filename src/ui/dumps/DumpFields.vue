<script setup lang="ts">
import { computed } from 'vue';
import DumpValue from '@ui/dumps/DumpValue.vue';
import { fieldRows } from '../../shared/dumpTypes';

// Generic view for registry types with `fields: true` (e.g. http).
const props = defineProps<{ body: unknown }>();

const rows = computed(() => fieldRows(props.body));
</script>

<template>
    <div class="dstable">
        <table class="table w-full">
            <tbody>
                <tr
                    v-for="[label, value] in rows"
                    :key="label"
                >
                    <td class="text-xs p-2 font-semibold bg-base-200 w-32 align-top">{{ label }}</td>
                    <td class="text-xs p-2 break-words"><DumpValue :value="value" /></td>
                </tr>
            </tbody>
        </table>
    </div>
</template>
