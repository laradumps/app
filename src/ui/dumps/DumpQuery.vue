<script setup lang="ts">
import { computed } from 'vue';
import { formatDialect, postgresql, sql as sqlDialect } from 'sql-formatter';

import hljs from 'highlight.js/lib/core';
import sql from 'highlight.js/lib/languages/sql';
hljs.registerLanguage('sql', sql);

interface Query {
    sql: string;
    query: string;
    time: number;
    driver: string;
    connectionName?: string;
}

const props = defineProps<{
    query: Query;
}>();

const formattedSql = computed(() => {
    const sql = props.query.sql ?? props.query.query;

    const dialect = props.query.driver === 'pgsql' || props.query.driver === 'postgresql' ? postgresql : sqlDialect;

    if (sql != null) {
        const formattedSql = formatDialect(sql, { indent: '    ', dialect });

        return hljs.highlight(formattedSql, { language: 'sql' }).value;
    }
});
</script>

<template>
    <div class="space-y-2 w-full">
        <div
            :class="props.query.connectionName ? 'justify-between' : 'justify-end'"
            class="flex items-center text-xs text-base-content/55"
        >
            <span v-if="props.query.connectionName">
                {{ props.query.connectionName }}
            </span>
            <span v-if="props.query.time != null"> {{ props.query.time.toFixed(2) }} ms </span>
        </div>
        <code
            ref="codeContainer"
            class="text-base-content language-sql rounded text-xs! leading-5"
            v-html="formattedSql"
        ></code>
    </div>
</template>

<style scoped>
@reference "../../renderer/styles.css";
</style>
