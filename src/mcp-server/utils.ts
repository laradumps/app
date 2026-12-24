import { redact } from '../shared/lens-mcp';

const API_BASE = 'http://127.0.0.1:9191/api/mcp';

export async function fetchData(endpoint: string, data?: any) {
    try {
        const options: RequestInit = {
            method: data ? 'POST' : 'GET'
        };

        if (data) {
            options.headers = {
                'Content-Type': 'application/json'
            };
            options.body = JSON.stringify(data);
        }

        const response = await fetch(`${API_BASE}/${endpoint}`, options);

        if (!response.ok) {
            const body = await response.json().catch(() => null);
            const detail = typeof body?.error === 'string' ? body.error : response.statusText;
            return { error: `Failed to fetch ${endpoint}: ${detail}` };
        }

        return redact(await response.json()) as any;
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

export const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

export const json = (value: unknown) => text(JSON.stringify(value, null, 2));

export const failure = (error: string) => text(`Error: ${error}`);
