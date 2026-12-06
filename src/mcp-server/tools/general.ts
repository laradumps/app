import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { fetchData, API_URL } from '../utils.js';

type McpTextContent = {
    type: 'text';
    text: string;
};

type McpToolResponse = {
    content: McpTextContent[];
};

function textResponse(text: string): McpToolResponse {
    return {
        content: [
            {
                type: 'text',
                text
            }
        ]
    };
}

function errorResponse(error: unknown): McpToolResponse {
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : JSON.stringify(error);

    return textResponse(`Error: ${message}`);
}

async function fetchTool(endpoint: string, limit?: number): Promise<McpToolResponse> {
    const data = await fetchData(endpoint);

    if (data.error) {
        return errorResponse(data.error);
    }

    if (limit) {
        let items = Array.isArray(data) ? data : Object.values(data);
        items = items.slice(-limit);
        return textResponse(JSON.stringify(items, null, 2));
    }

    return textResponse(JSON.stringify(data, null, 2));
}

async function executeCommand(endpoint: string, successMessage: string): Promise<McpToolResponse> {
    try {
        const response = await fetch(`${API_URL}/${endpoint}`, {
            method: 'POST'
        });

        if (!response.ok) {
            return errorResponse(`HTTP Error: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.error) {
            return errorResponse(data.error);
        }

        return textResponse(successMessage);
    } catch (error) {
        return errorResponse(error);
    }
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

    server.registerTool('confetti', { description: 'Fire confetti implementation' }, () =>
        executeCommand('confetti', 'Confetti fired!')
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

            if (data.error) {
                return errorResponse(data.error);
            }

            return textResponse(`Successfully set ${env} to ${data.enabled ? 'enabled' : 'disabled'}`);
        }
    );
}
