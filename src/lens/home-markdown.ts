import type { RequestRecord } from './request-tree';

export type HomeIssue = { level: 'error' | 'warn' | 'info'; title: string; detail: string; source: string };
export type HomeMetric = { label: string; value: number; detail: string };
export type HomeSummary = {
    requests: RequestRecord[];
    issues: HomeIssue[];
    metrics: HomeMetric[];
    requestChart: { max: number; avg: number };
    queryChart: { max: number; avg: number; p95: number; slowest: { ms: number; sql: string } | null };
};

export const ms = (value: number) =>
    value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${value < 10 ? value.toFixed(2) : Math.round(value)}ms`;

const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\s+/g, ' ');

const fence = (text: string) => ['  ```', ...text.split('\n').map((line) => `  ${line}`), '  ```'];

const issueLines = (issue: HomeIssue) => [
    `- **${issue.level}** · ${issue.title}${issue.source ? ` · ${issue.source}` : ''}`,
    ...(issue.detail ? fence(issue.detail) : [])
];

const requestRow = (r: RequestRecord) => {
    const queries = r.summary?.counts?.queries ?? 0;
    const notes = [r.summary?.n_plus_one ? `${r.summary.n_plus_one} N+1` : '', r.exception ?? ''].filter(Boolean);
    return `| ${r.method} | ${cell(r.path)} | ${cell(r.route ?? '')} | ${r.status} | ${ms(r.duration_ms)} | ${queries}${r.summary?.query_ms ? ` (${ms(r.summary.query_ms)})` : ''} | ${cell(notes.join(' · '))} |`;
};

export const homeMarkdown = ({ requests, issues, metrics, requestChart, queryChart }: HomeSummary) => {
    const total = requests.reduce((sum, r) => sum + r.duration_ms, 0);
    const slowest = [...requests].sort((a, b) => b.duration_ms - a.duration_ms).slice(0, 3);
    return [
        '# Laravel activity recorded by LaraDumps Lens',
        '',
        'Review these requests. Find bugs, slow paths, N+1 and duplicate queries, and suggest fixes with code.',
        '',
        `${requests.length} ${requests.length === 1 ? 'request' : 'requests'} · ${ms(total)} total`,
        '',
        '## Needs attention',
        '',
        ...(issues.length ? issues.flatMap(issueLines) : ['Nothing flagged.']),
        '',
        '## Totals',
        '',
        ...metrics.map((m) => `- ${m.label}: ${m.value}${m.detail ? ` (${m.detail})` : ''}`),
        '',
        '## Timing',
        '',
        ...(requests.length ? [`- Request duration: peak ${ms(requestChart.max)}, avg ${ms(requestChart.avg)}`] : []),
        ...(queryChart.slowest
            ? [
                  `- Query latency: max ${ms(queryChart.max)}, avg ${ms(queryChart.avg)}, p95 ${ms(queryChart.p95)}`,
                  `- Slowest query (${ms(queryChart.slowest.ms)}):`,
                  ...fence(queryChart.slowest.sql)
              ]
            : []),
        ...(slowest.length > 1
            ? [
                  '- Slowest requests:',
                  ...slowest.map((r) => `  - ${r.method} ${r.path} · ${r.status} · ${ms(r.duration_ms)}`)
              ]
            : []),
        '',
        '## Requests',
        '',
        '| Method | Path | Route | Status | Duration | Queries | Notes |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...requests.map(requestRow),
        ''
    ].join('\n');
};
