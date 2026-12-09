import assert from 'node:assert/strict';
import test from 'node:test';
import { homeMarkdown } from './home-markdown.ts';

const request = (over: Record<string, unknown>) =>
    ({
        id: 'r1',
        kind: 'page',
        method: 'GET',
        path: '/dashboard',
        route: 'dashboard',
        status: 200,
        duration_ms: 1610,
        started_at: 0,
        dropped: 0,
        ...over
    }) as never;

const empty = {
    requests: [],
    issues: [],
    metrics: [],
    requestChart: { max: 0, avg: 0 },
    queryChart: { max: 0, avg: 0, p95: 0, slowest: null }
};

test('copies issues, totals, timing and every request', () => {
    const md = homeMarkdown({
        requests: [
            request({ summary: { counts: { queries: 23 }, query_ms: 40, n_plus_one: 1 } }),
            request({
                id: 'r2',
                method: 'POST',
                path: '/a|b',
                route: null,
                status: 500,
                duration_ms: 5,
                exception: 'Boom'
            })
        ],
        issues: [
            {
                level: 'warn',
                title: 'Duplicate, ran 2 times',
                detail: 'select * from `topics`',
                source: 'Chapter.php:837'
            }
        ],
        metrics: [{ label: 'Queries', value: 23, detail: '40ms total · 1 N+1' }],
        requestChart: { max: 1610, avg: 807.5 },
        queryChart: { max: 12, avg: 1.74, p95: 9, slowest: { ms: 12, sql: 'select * from `videos`' } }
    });

    assert.match(md, /2 requests · 1\.61s total/);
    assert.match(
        md,
        /- \*\*warn\*\* · Duplicate, ran 2 times · Chapter\.php:837\n {2}```\n {2}select \* from `topics`\n {2}```/
    );
    assert.match(md, /- Queries: 23 \(40ms total · 1 N\+1\)/);
    assert.match(md, /- Request duration: peak 1\.61s, avg 808ms/);
    assert.match(md, /- Query latency: max 12ms, avg 1\.74ms, p95 9\.00ms/);
    assert.match(md, /- Slowest query \(12ms\):\n {2}```\n {2}select \* from `videos`/);
    assert.match(md, / {2}- GET \/dashboard · 200 · 1\.61s\n {2}- POST \/a\|b · 500 · 5\.00ms/);
    assert.match(md, /\| GET \| \/dashboard \| dashboard \| 200 \| 1\.61s \| 23 \(40ms\) \| 1 N\+1 \|/);
    assert.match(md, /\| POST \| \/a\\\|b \|  \| 500 \| 5\.00ms \| 0 \| Boom \|/);
});

test('says when nothing needs attention', () => {
    const md = homeMarkdown(empty);
    assert.match(md, /## Needs attention\n\nNothing flagged\./);
    assert.doesNotMatch(md, /Request duration|Slowest/);
});
