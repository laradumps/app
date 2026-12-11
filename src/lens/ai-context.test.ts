import assert from 'node:assert/strict';
import test from 'node:test';
import { AI_ITEM_LINES, aiContext, copiedLabel, safePath } from './ai-context.ts';

const record = {
    id: 'a1b2c3',
    kind: 'page',
    method: 'GET',
    path: '/posts/42',
    route: 'posts.show',
    status: 200,
    duration_ms: 212,
    started_at: new Date(2026, 11, 7, 14, 3).getTime() / 1000,
    dropped: 0
} as any;

const markdown = '**GET /posts/42** · 200 · 212.0 ms · N+1\n- `php artisan lens:queries a1b2c3`';

test('builds the request context with the header, the request markdown and the lens:context line', () => {
    assert.equal(
        aiContext(record, markdown),
        [
            'Lens context · GET /posts/42 · req a1b2c3 · 2026-12-07 14:03',
            markdown,
            '',
            'Full context: php artisan lens:context a1b2c3'
        ].join('\n')
    );
});

test('names the selected item and points lens:context at it', () => {
    const text = aiContext(record, markdown, {
        id: 'q7',
        kind: 'query',
        title: 'app/Http/Controllers/PostController.php:31',
        detail: ['select * from posts where id = ?']
    });

    assert.ok(
        text.startsWith(
            'Lens context · GET /posts/42 · req a1b2c3 · 2026-12-07 14:03\nSelected: query q7 · app/Http'
        )
    );
    assert.ok(text.includes('```\nselect * from posts where id = ?\n```'));
    assert.ok(text.endsWith('\n\nFull context: php artisan lens:context a1b2c3 --item=q7'));
});

test('keeps the pasted text small whatever the item holds', () => {
    const detail = Array.from({ length: 5000 }, (_, i) => `frame ${i} ${'x'.repeat(80)}`);
    const text = aiContext(record, markdown, { id: 'e1', kind: 'exception', title: 'RuntimeException', detail });

    assert.equal(text.split('\n').filter((l) => l.startsWith('frame ')).length, AI_ITEM_LINES);
    assert.ok(text.includes('\n…\n```'));
    assert.ok(text.length < 5000);
});

test('says how much it copied', () => {
    assert.equal(copiedLabel(840), 'Copied 840 chars');
    assert.equal(copiedLabel(1234), 'Copied 1.2k chars');
});

test('keeps query string keys and drops their values', () => {
    assert.equal(safePath('/login?token=abc123&page=2'), '/login?token=…&page=…');
    assert.equal(safePath('/orders'), '/orders');
});

test('names a Livewire component without pasting its state', () => {
    const text = aiContext(record, markdown, {
        id: 'livewire-abc123',
        kind: 'livewire',
        title: 'checkout-form',
        livewire: { component: 'abc123', name: 'checkout-form', state: { password: 'hunter2' } }
    });

    assert.ok(text.includes('Selected: livewire livewire-abc123 · checkout-form'));
    assert.ok(!text.includes('hunter2'));
    assert.ok(text.endsWith('php artisan lens:context a1b2c3 --item=livewire-abc123'));
});
