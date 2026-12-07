import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPageTagging } from './page.ts';

function fakeWindow() {
    const sent: { url: string; headers: Headers }[] = [];
    const win = {
        location: { href: 'http://app.test/dashboard' },
        fetch: async (input: string, init?: RequestInit) => {
            sent.push({ url: input, headers: new Headers(init?.headers) });
            return new Response('', { headers: { 'X-LaraDumps-Request': `r${sent.length}` } });
        }
    } as unknown as Window & typeof globalThis;
    return { win, sent };
}

test('tags same-origin calls with the page of this tab and leaves other origins alone', async () => {
    const { win, sent } = fakeWindow();
    installPageTagging(win, 'a'.repeat(32));

    await win.fetch('/livewire/update');
    await win.fetch('https://cdn.example.com/x.js');

    assert.equal(sent[0].headers.get('X-LaraDumps-Page'), 'a'.repeat(32));
    assert.equal(sent[1].headers.has('X-LaraDumps-Page'), false);
});

test('patches once, follows the page the tab moves to, and keeps responses until the loader listens', async () => {
    const { win, sent } = fakeWindow();
    const net = installPageTagging(win, 'a'.repeat(32));
    installPageTagging(win, 'b'.repeat(32));

    await win.fetch('/one');
    await new Promise((r) => setTimeout(r, 0));
    const seen: string[] = [];
    net.onResponse = (id) => id && seen.push(id);
    for (const [id, summary] of net.pending.splice(0)) net.onResponse(id, summary);
    await win.fetch('/two');
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(sent.length, 2);
    assert.equal(sent[0].headers.get('X-LaraDumps-Page'), 'b'.repeat(32));
    assert.deepEqual(seen, ['r1', 'r2']);
});

test('marks the page a tab left as gone, keeps the list short and never the page now open', async () => {
    const { markGone } = await import('./page.ts');
    const a = 'a'.repeat(32);
    const b = 'b'.repeat(32);
    const c = 'c'.repeat(32);

    const cookie = markGone(`x=1; laradumps_lens_gone=${a},${c},bogus`, b, c);

    assert.equal(cookie, `laradumps_lens_gone=${a},${b}; path=/; SameSite=Lax; max-age=600`);
});
