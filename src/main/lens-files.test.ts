import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readLensStore } from './lens-files.ts';

const record = (id: string, startedAt: number) => JSON.stringify({ id, kind: 'page', method: 'GET', path: '/', status: 200, started_at: startedAt, payloads: [] });

test('lens mcp: reads page files and backend.jsonl from the project, and nothing else', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'lens-mcp-'));
    const dir = path.join(project, 'storage', 'framework', 'laradumps', 'lens');
    try {
        assert.equal(readLensStore(project).exists, false);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${'b'.repeat(32)}.jsonl`), record('req-orders', 2) + '\n');
        fs.writeFileSync(path.join(dir, 'backend.jsonl'), record('req-api', 3) + '\n');
        fs.writeFileSync(path.join(dir, 'job-req-orders.jsonl'), record('req-home', 1) + '\n');
        fs.writeFileSync(path.join(dir, 'notes.jsonl'), record('req-home', 1) + '\n');

        const read = readLensStore(project);
        assert.equal(read.exists, true);
        assert.deepEqual(read.records.map((record) => record.id).sort(), ['req-api', 'req-orders']);
    } finally {
        fs.rmSync(project, { recursive: true, force: true });
    }
});
