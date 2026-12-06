import assert from 'node:assert/strict';
import test from 'node:test';
import { mailBadgeCount } from './mail-badge.ts';

const row = (kind: string, target: string) => ({
    cells: [kind, 'App\\Notifications\\Shipped', target],
    badge: null,
    duration: null,
    detail: null
});
const notifications = (rows: ReturnType<typeof row>[]) => ({
    id: 'notifications',
    label: 'Notifications',
    icon: 'bolt',
    group: 'mail',
    count: rows.length,
    blocks: [{ kind: 'table' as const, title: null, columns: ['Kind', 'Name', 'Target'], rows }]
});

test('a mail notification counts once, as the email it sent', () => {
    assert.equal(mailBadgeCount(1, [notifications([row('Notification', 'mail → App\\Models\\User#1')])]), 1);
    assert.equal(
        mailBadgeCount(1, [
            notifications([
                row('Notification', 'mail → App\\Models\\User#1'),
                row('Notification', 'database → App\\Models\\User#1'),
                row('Failed', 'mail')
            ])
        ]),
        3
    );
    assert.equal(mailBadgeCount(0, [{ ...notifications([]), id: 'custom', count: 2 }]), 2);
});
