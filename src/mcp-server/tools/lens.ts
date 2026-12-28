import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failure, fetchData, forProject, projectInput, text } from '../utils.js';

/**
 * Lens: what the Laravel package recorded per request (queries, N+1, errors, logs, jobs, HTTP calls, timeline),
 * read by the desktop app from the selected project's store and redacted like `php artisan lens:context`.
 */
export function registerLensTools(server: McpServer) {
    server.registerTool(
        'lens_requests',
        {
            description:
                'List the requests, jobs, commands and tests LaraDumps Lens recorded in a connected Laravel project, newest first, ' +
                'with status, duration, query count, N+1 count and issues. Use it to find a request to inspect with lens_request.',
            inputSchema: {
                issues: z
                    .boolean()
                    .optional()
                    .describe(
                        'Only requests with an N+1, a failed query, an error status, 50+ queries, 1 s+ or an exception'
                    ),
                route: z
                    .string()
                    .optional()
                    .describe(
                        'A method and path like "GET /orders", a pattern like "/api/*", a route name or part of a path'
                    ),
                kind: z
                    .enum([
                        'page',
                        'redirect',
                        'livewire',
                        'inertia',
                        'ajax',
                        'fetch',
                        'api',
                        'job',
                        'command',
                        'schedule',
                        'test'
                    ])
                    .optional()
                    .describe('Only one kind of record'),
                limit: z.number().int().min(1).max(100).optional().describe('How many to return (default 20)'),
                ...projectInput
            }
        },
        ({ issues, route, kind, limit, project }) =>
            forProject(project, async (params) => {
                if (issues) params.set('issues', 'true');
                if (route) params.set('route', route);
                if (kind) params.set('kind', kind);
                if (limit) params.set('limit', String(limit));
                const data = await fetchData(`lens/requests?${params}`);
                if (data.error) return failure(data.error);
                if (!Array.isArray(data.rows) || data.rows.length === 0) return text('No Lens requests match.');

                return text(
                    JSON.stringify(data, null, 2) + '\n\nNext: lens_request with one of these ids (or "latest").'
                );
            })
    );

    server.registerTool(
        'lens_request',
        {
            description:
                'Inspect one request LaraDumps Lens recorded: route, status, timing, exceptions and error logs, failed queries, ' +
                'queries grouped by shape with N+1, duplicate and slow flags and an eager-loading hint, the profile (slowest code paths), outgoing HTTP calls, jobs, ' +
                'mail, logs, dumps and timeline. Secrets are redacted.',
            inputSchema: {
                id: z.string().describe('The request id from lens_requests, or "latest" for the newest one'),
                ...projectInput
            }
        },
        ({ id, project }) =>
            forProject(project, async (params) => {
                const data = await fetchData(`lens/requests/${encodeURIComponent(id)}?${params}`);
                if (data.error) return failure(data.error);
                return text(typeof data.markdown === 'string' ? data.markdown : JSON.stringify(data, null, 2));
            })
    );
}
