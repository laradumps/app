import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failure, fetchData, forProject, json, projectInput, text } from '../utils.js';

const executeCommand = (endpoint: string, successMessage: string) =>
    forProject(undefined, async () => {
        const data = await fetchData(endpoint, {});

        return data.error ? failure(data.error) : text(successMessage);
    });

export function registerGeneralTools(server: McpServer) {
    server.registerTool(
        'get_dumps',
        {
            description: 'Get the captured dumps of a project',
            inputSchema: {
                limit: z.number().optional().describe('Limit the number of dumps returned'),
                ...projectInput
            }
        },
        ({ limit, project }) =>
            forProject(project, async (params) => {
                const data = await fetchData(`dumps?${params}`);
                if (data.error) return failure(data.error);

                return json(limit ? data.slice(-limit) : data);
            })
    );

    server.registerTool(
        'get_project_info',
        { description: 'Get the project on screen in LaraDumps and every other connected project' },
        async () => {
            const data = await fetchData('project-info');

            return data.error ? failure(data.error) : json(data);
        }
    );

    server.registerTool('clear_logs', { description: 'Clear the captured logs of the project on screen' }, () =>
        executeCommand('clear-logs', 'Logs cleared!')
    );

    server.registerTool('clear_dumps', { description: 'Clear the captured dumps of the project on screen' }, () =>
        executeCommand('clear-dumps', 'Dumps cleared!')
    );

    server.registerTool(
        'toggle_env',
        {
            description:
                'Enable, disable or toggle a environment/watcher (e.g. logs, profiler) for the current project. Use this to control what LaraDumps listens to.',
            inputSchema: {
                env: z.string().describe('The environment name to toggle (e.g. logs, profiler)'),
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
