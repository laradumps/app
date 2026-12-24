import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failure, fetchData, json, text } from '../utils.js';

export function registerLogTools(server: McpServer) {
    server.registerTool(
        'get_logs',
        {
            description: 'Get all captured logs',
            inputSchema: {
                limit: z.number().optional().describe('Limit the number of logs returned')
            }
        },
        async ({ limit }) => {
            const data = await fetchData('logs');
            if (data.error) return failure(data.error);

            const logs = limit ? data.slice(-limit) : data;

            return json(
                logs.map((log: any) => ({
                    id: log.log_id,
                    level: log.level,
                    message: log.message,
                    context: log.context,
                    created_at: log.created_at
                }))
            );
        }
    );

    server.registerTool(
        'get_log_details',
        {
            description: 'Get full details of a specific log by ID',
            inputSchema: {
                log_id: z.string().describe('The ID of the log to retrieve')
            }
        },
        async ({ log_id }) => {
            const data = await fetchData('logs');
            if (data.error) return failure(data.error);

            const log = data.find((l: any) => l.log_id === log_id || l.id === log_id);

            return log ? json(log) : text(`Log with ID ${log_id} not found.`);
        }
    );

    server.registerTool('summarize_logs', { description: 'Summarize the recent application logs' }, async () => {
        const data = await fetchData('logs');

        return data.error ? text(`Failed to fetch logs: ${data.error}`) : json(data.slice(-50));
    });
}
