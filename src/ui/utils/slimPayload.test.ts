import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slimPayload } from './slimPayload.ts';

test('drops empty fields the screens never read', () => {
    const payload = slimPayload({
        id: '1',
        code_snippet: [],
        extra: { context: {} },
        related_job: null,
        queries: { query: { sql: 'select 1' }, argv: null, explain_nodes: [] }
    });
    assert.deepEqual(payload, { id: '1', queries: { query: { sql: 'select 1' } } });
});

test('keeps fields that carry data', () => {
    const payload = {
        id: '2',
        code_snippet: [{ file: 'a.php', line: 1 }],
        extra: { context: { user: 1 } },
        related_job: { job_id: 'j', display_name: 'Job' },
        queries: { argv: ['artisan', 'migrate'], explain_nodes: [{ table_name: 'users' }] }
    };
    assert.deepEqual(slimPayload(structuredClone(payload)), payload);
});
