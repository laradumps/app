import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const bundle = await build({
    entryPoints: [resolve(import.meta.dirname, 'utils.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'error'
});
const { forProject, text } = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
);

const shop = { project: 'shop', path: '/dev/shop', on_screen: true };
const api = { project: 'api & co', path: '/dev/api & co', on_screen: false };

const answering = (status: number, body: unknown) => {
    const urls: string[] = [];
    globalThis.fetch = (async (url: string) => {
        urls.push(url);
        return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    return urls;
};
const lines = (answer: any) => answer.content.map((part: any) => part.text);

test('every answer reads one fixed project and names it when others are connected', async () => {
    const urls = answering(200, { ...api, connected_projects: [shop, api] });
    const answer = await forProject('api & co', async (params: URLSearchParams) => text(params.get('project')));

    assert.equal(new URL(urls[0]).searchParams.get('project'), 'api & co');
    assert.equal(lines(answer)[0], '/dev/api & co');
    assert.match(lines(answer)[1], /This is api & co\. Also connected: shop\./);
});

test('one project gets no note, and a wrong name never falls back to the project on screen', async () => {
    answering(200, { ...shop, connected_projects: [shop] });
    assert.deepEqual(lines(await forProject(undefined, async () => text('ok'))), ['ok']);

    answering(404, { error: 'No single connected project matches "nope"' });
    const answer = await forProject('nope', async () => text('dumps of the wrong project'));
    assert.match(lines(answer)[0], /No single connected project matches/);
});
