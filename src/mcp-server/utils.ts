import { z } from 'zod';
import { redact } from '../shared/lens-mcp';
import { appPort } from '../shared/server-ports';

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

        const response = await fetch(`http://127.0.0.1:${appPort.current}/api/mcp/${endpoint}`, options);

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

type Answer = ReturnType<typeof text>;
type Connected = { project: string; path: string; on_screen: boolean };

export const projectInput = {
    project: z
        .string()
        .optional()
        .describe(
            'Name or path of a connected project, as get_project_info lists them. Omit it to read the project on screen in LaraDumps.'
        )
};

export async function forProject(
    project: string | undefined,
    read: (params: URLSearchParams) => Promise<Answer>
): Promise<Answer> {
    const info = await fetchData(`project-info${project ? `?${new URLSearchParams({ project })}` : ''}`);
    if (info.error && project) return failure(info.error);

    const answer = await read(new URLSearchParams(info.path ? { project: info.path } : {}));
    const others = ((info.connected_projects ?? []) as Connected[]).filter(({ path }) => path !== info.path);
    if (!others.length) return answer;

    const names = others.map((other) => other.project).join(', ');
    const note = `This is ${info.project}${info.on_screen ? ', the project on screen' : ''}. Also connected: ${names}. Pass "project" to read another one.`;
    return { content: [...answer.content, ...text(note).content] };
}
