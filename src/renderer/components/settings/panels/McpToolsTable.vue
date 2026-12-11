<script setup lang="ts">
import SettingsRow from '../SettingsRow.vue';

defineProps<{
    title: string;
    rows: { name: string; description: string }[];
}>();
</script>

<template>
    <section class="flex flex-col gap-2">
        <h3 class="text-ld-md font-medium text-base-content">{{ title }}</h3>
        <div>
            <SettingsRow
                v-for="row in rows"
                :key="row.name"
                :hint="row.description"
            >
                <template #label>
                    <code class="font-mono text-ld-sm">{{ row.name }}</code>
                </template>
            </SettingsRow>
        </div>
    </section>
</template>
