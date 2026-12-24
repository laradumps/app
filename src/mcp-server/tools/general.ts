import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failure, fetchData, json, text } from '../utils.js';

async function fetchTool(endpoint: string, limit?: number) {
    const data = await fetchData(endpoint);
    if (data.error) return failure(data.error);

    return json(limit ? data.slice(-limit) : data);
}

async function executeCommand(endpoint: string, successMessage: string) {
    const data = await fetchData(endpoint, {});

    return data.error ? failure(data.error) : text(successMessage);
}

export function registerGeneralTools(server: McpServer) {
    server.registerTool(
        'get_dumps',
        {
            description: 'Get all captured dumps',
            inputSchema: {
                limit: z.number().optional().describe('Limit the number of dumps returned')
            }
        },
        ({ limit }) => fetchTool('dumps', limit)
    );

    server.registerTool('get_project_info', { description: 'Get current project information' }, () =>
        fetchTool('project-info')
    );

    server.registerTool('clear_logs', { description: 'Clear all captured logs' }, () =>
        executeCommand('clear-logs', 'Logs cleared!')
    );

    server.registerTool('clear_dumps', { description: 'Clear all captured dumps' }, () =>
        executeCommand('clear-dumps', 'Dumps cleared!')
    );

    server.registerTool(
        'toggle_env',
        {
            description:
                'Enable, disable or toggle a environment/watcher (e.g. logs, profiler) for the current project. Use this to control what LaraDumps listens to.',
            inputSchema: {
                env: z
                    .string()
                    .describe('The environment name to toggle (e.g. logs, profiler)'),
                action: z
                    .enum(['enable', 'disable', 'toggle'])
                    .optional()
                    .describe('The action to perform. Defaults to toggle.')
            }
        },
        async ({ env, action }) => {
            const data = await fetchData('toggle-env', { env, action });
            if (data.error) return failure(data.error);

            return text(`Successfully set ${env} to ${data.enabled ? 'enabled' : 'disabled'}`);
        }
    );
}
