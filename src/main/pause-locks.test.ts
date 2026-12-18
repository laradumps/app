import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PAUSE_SECONDS, PauseLocks } from './pause-locks.ts';
import { toInternal } from '../shared/contract-map.ts';
import { isDumpType } from '../shared/dumpTypes.ts';
import { passesHibernation } from './tray-status.ts';

const LOCK = '0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';

test('pause: a lock holds until Continue releases it', () => {
    const locks = new PauseLocks();
    assert.equal(locks.add(LOCK, 300, 0), true);
    assert.equal(locks.isActive(LOCK, 1000), true);
    assert.equal(locks.release(LOCK), true);
    assert.equal(locks.isActive(LOCK, 1000), false);
    assert.equal(locks.release(LOCK), false);
});

test('pause: a lock ends by itself at its timeout, capped at an hour', () => {
    const locks = new PauseLocks();
    locks.add(LOCK, 10, 0);
    assert.equal(locks.isActive(LOCK, 9_999), true);
    assert.equal(locks.isActive(LOCK, 10_000), false);

    locks.add(LOCK, 99_999, 0);
    assert.equal(locks.isActive(LOCK, MAX_PAUSE_SECONDS * 1000 - 1), true);
    assert.equal(locks.isActive(LOCK, MAX_PAUSE_SECONDS * 1000), false);

    locks.add(LOCK, undefined, 0);
    assert.equal(locks.isActive(LOCK, 299_000), true);
});

test('pause: ids that are not lock ids are refused, and quitting releases every lock', () => {
    const locks = new PauseLocks();
    assert.equal(locks.add('../../etc', 10), false);
    assert.equal(locks.add(42, 10), false);
    assert.equal(locks.add('', 10), false);
    locks.add(LOCK, 10);
    locks.add('1b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4', 10);
    assert.equal(locks.releaseAll(), 2);
    assert.equal(locks.size, 0);
});

test('pause: a v5 pause item reaches the app as a known type that shows while hibernating', () => {
    const messages = toInternal(
        { id: 'p1', type: 'pause', src: { file: '/app/routes/web.php', line: 9 }, body: { lock: LOCK, timeout: 300 } } as any,
        { project: { path: '/app' }, trace: 'req-1' } as any
    );
    assert.equal(messages[0].type, 'pause');
    assert.deepEqual(messages[0].pause, { lock: LOCK, timeout: 300 });
    assert.equal(messages[0].to_screen.screen_name, 'home');
    assert.equal(isDumpType('pause'), true);
    assert.equal(passesHibernation('pause'), true);
});
