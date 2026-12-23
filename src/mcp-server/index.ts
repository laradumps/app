import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { localhostHostValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import express from 'express';
import { registerTools } from './tools';
import { registerPrompts } from './prompts';
import { listenMcp } from './listen';
import http from 'http';
import crypto from 'crypto';

export interface McpServerInstance {
    server: McpServer | null;
    httpServer: http.Server | null;
    stop: () => void;
}

export interface McpHandler {
    handle: http.RequestListener;
    stop: () => Promise<void>;
}

type Logger = (message: string, type?: 'info' | 'error') => void;

interface McpSession {
    server: McpServer;
    transport: StreamableHTTPServerTransport;
}

// Build a fully-configured McpServer for a single connection. The Streamable HTTP
// transport is stateful and a Protocol instance may only be connected to one transport
// at a time, so every client session gets its own server + transport pair.
export const INSTRUCTIONS = [
    'LaraDumps is running on this machine and records what the local Laravel app just did, per request.',
    'Prefer these tools over reading log files, guessing from code, or tools that only return the last log error:',
    '- lens_requests, then lens_request: route, status, timing, exception with source, queries with N+1/duplicate/slow flags and file:line, Livewire/Inertia, jobs, mail, HTTP calls.',
    '- analyze_profiler: where the time of a request went.',
    '- get_dumps and get_logs: what the developer sent with ds() and what the app logged.',
    'Ask the developer to reload the page or rerun the command when no request matches.'
].join('\n');

const buildServer = (): McpServer => {
    const server = new McpServer(
        {
            name: 'LaraDumps MCP Server',
            version: '1.0.0'
        },
        { instructions: INSTRUCTIONS }
    );

    registerTools(server);
    registerPrompts(server);

    return server;
};

export function createMcpHandler(logger: Logger = console.error): McpHandler {
    // Active sessions keyed by the Mcp-Session-Id handed back to the client.
    const sessions: Record<string, McpSession> = {};

    logger(`HTTP mode - Starting Express app...`);

    const app = express();
    app.use(localhostHostValidation());
    app.use(express.json({ limit: '10mb' }));

    logger('Express app created, host validation and JSON middleware enabled');
    logger('Registering endpoints...');

    app.use((req: any, res: any, next: any) => {
        if (req.path === '/mcp') {
            logger(`Incoming ${req.method} request to ${req.url}`);
        }
        next();
    });

    const handleMcpRequest = async (req: any, res: any) => {
        try {
            const sessionId = req.headers['mcp-session-id'] as string | undefined;
            let transport: StreamableHTTPServerTransport;

            if (sessionId && sessions[sessionId]) {
                // Existing session - reuse its transport.
                transport = sessions[sessionId].transport;
            } else if (!sessionId && req.method === 'POST' && isInitializeRequest(req.body)) {
                // New client initialization - create a dedicated server + transport.
                const server = buildServer();

                transport = new StreamableHTTPServerTransport({
                    sessionIdGenerator: () => crypto.randomUUID(),
                    onsessioninitialized: (sid: string) => {
                        sessions[sid] = { server, transport };
                        logger(`MCP session initialized: ${sid}`);
                    }
                });

                transport.onclose = () => {
                    const sid = transport.sessionId;
                    if (sid && sessions[sid]) {
                        delete sessions[sid];
                        logger(`MCP session closed: ${sid}`);
                    }
                };

                await server.connect(transport);
            } else {
                // Non-initialize request without a known session id.
                res.status(400).json({
                    jsonrpc: '2.0',
                    error: { code: -32000, message: 'Bad Request: No valid session ID' },
                    id: null
                });
                return;
            }

            await transport.handleRequest(req, res, req.body);
            logger(`${req.method} /mcp request handled`);
        } catch (err) {
            logger(`CRITICAL Error in ${req.method} /mcp: ${err}`, 'error');
            if (err instanceof Error) {
                logger(`Stack: ${err.stack}`, 'error');
            }
            if (!res.headersSent) {
                res.status(500).send('Internal Server Error');
            }
        }
    };

    app.all('/mcp', handleMcpRequest);
    logger('  ALL /mcp');

    // Handlers for OAuth discovery to avoid 404s that might confuse clients
    app.get('/.well-known/oauth-authorization-server', (req, res) => {
        logger('Handling GET /.well-known/oauth-authorization-server (Returning 404 - Not Supported)');
        res.status(404).json({ error: 'OAuth not supported' });
    });

    app.get('/.well-known/openid-configuration', (req, res) => {
        logger('Handling GET /.well-known/openid-configuration (Returning 404 - Not Supported)');
        res.status(404).json({ error: 'OpenID not supported' });
    });

    // OAuth Dynamic Client Registration fallback. Return JSON (not Express' default HTML)
    // so a client SDK attempting DCR doesn't crash parsing the 404 body.
    app.post('/register', (req, res) => {
        logger('Handling POST /register (Returning 404 - OAuth not supported)');
        res.status(404).json({ error: 'OAuth not supported' });
    });

    const closeSessions = async () => {
        const sessionIds = Object.keys(sessions);
        if (sessionIds.length > 0) {
            logger(`Closing ${sessionIds.length} MCP session(s)...`);
            for (const sid of sessionIds) {
                try {
                    await sessions[sid].server.close();
                } catch (err) {
                    logger(`Error closing session ${sid}: ${err}`, 'error');
                }
                delete sessions[sid];
            }
        }
    };

    return { handle: app, stop: closeSessions };
}

export async function createMcpServer(port: number = 0, logger: Logger = console.error): Promise<McpServerInstance> {
    logger('Creating MCP Server instance...');

    if (port > 0) {
        const handler = createMcpHandler(logger);
        const httpServer = await listenMcp(handler.handle, port);
        logger(`LaraDumps MCP Server running on Streamable HTTP mode at http://127.0.0.1:${port}/mcp`);

        return {
            server: null,
            httpServer,
            stop: async () => {
                await handler.stop();
                httpServer.close();
            }
        };
    }

    logger('Stdio mode - For standalone/Claude Desktop execution');
    const stdioServer = buildServer();
    await stdioServer.connect(new StdioServerTransport());
    logger('LaraDumps MCP Server running on Stdio mode');

    return { server: stdioServer, httpServer: null, stop: () => stdioServer.close() };
}

const isStandalone = process.argv[1]?.endsWith('mcp-server.js');

if (isStandalone) {
    process.on('exit', (code) => {
        console.error(`Process exiting with code: ${code}`);
    });

    process.on('uncaughtException', (err) => {
        console.error('Uncaught Exception:', err);
    });

    const args = process.argv.slice(2);
    const portIndex = args.indexOf('--port');
    const port = portIndex !== -1 ? parseInt(args[portIndex + 1], 10) : 0;

    createMcpServer(port).catch((err) => {
        console.error('Server failed to start:', err);
        process.exit(1);
    });
}
