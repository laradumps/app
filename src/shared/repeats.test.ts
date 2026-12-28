import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameToInternal } from './contract.ts';
import { RepeatMemory, localFingerprint } from './repeats.ts';
import { mergeRepeat, repeatBuckets } from '../ui/utils/repeats.ts';

const log = (id: string, message = 'parse_str(): Passing null') => ({
    id,
    type: 'log_application',
    log_application: { level: 'warning', message, context: ['x', id] },
    ide_handle: { real_path: 'app/Actions/RemoveParams.php', line: '11' },
    to_screen: { screen_name: 'logs' }
});

test('repeats: a frame carries the fingerprint and a repeat becomes an internal repeat', () => {
    const { messages, errors } = frameToInternal({
        v: 5,
        client: 'laradumps-core',
        trace: 'req-2',
        items: [
            { id: 'a', type: 'dump', fp: 'a1b2c3d4e5f6a7b8', body: { dump: '1' } },
            { id: 'b', type: 'repeat', at: 2000, body: { fp: 'a1b2c3d4e5f6a7b8', n: 3 } },
            { id: 'c', type: 'repeat', body: { n: 1 } }
        ]
    });

    assert.deepEqual(errors, []);
    assert.equal(messages[0].fp, 'a1b2c3d4e5f6a7b8');
    assert.deepEqual(messages[1], { id: 'b', type: 'repeat', repeat: { fp: 'a1b2c3d4e5f6a7b8', n: 3 }, request_id: 'req-2', sent_at: 2 });
    assert.equal(messages.length, 2);
});

test('repeats: the local fingerprint ignores the log id and VarDumper ids, not the message', () => {
    assert.equal(localFingerprint(log('1')), localFingerprint(log('2')));
    assert.notEqual(localFingerprint(log('1')), localFingerprint(log('1', 'other')));
    assert.equal(
        localFingerprint({ type: 'dump', dump: { dump: '<pre id=sf-dump-1>User {#12' } }),
        localFingerprint({ type: 'dump', dump: { dump: '<pre id=sf-dump-9>User {#40' } })
    );
    assert.equal(localFingerprint({ type: 'queries', queries: {} }), undefined);
});

test('repeats: a trace is not a repeat once the code around the line was edited', () => {
    const trace = (code: string) => ({ type: 'trace', trace: [], code_snippet: [{ file: '/shop/app/Price.php', line: 16, snippet: { 16: code } }] });

    assert.equal(localFingerprint(trace('ds()->trace();')), localFingerprint(trace('ds()->trace();')));
    assert.notEqual(localFingerprint(trace('ds()->trace();')), localFingerprint(trace('ds()->trace(); return 0;')));
});

test('repeats: memory rebuilds the full message for a known fingerprint and forgets the oldest', () => {
    const memory = new RepeatMemory(2);
    memory.remember({ ...log('1'), fp: 'f1', date_time: new Date(0) });
    memory.remember({ ...log('2'), fp: 'f2' });

    const full = memory.resolve({ id: 'r', type: 'repeat', repeat: { fp: 'f1', n: 4 }, request_id: 'req-9', sent_at: 5 });
    assert.equal(full?.id, 'r');
    assert.equal(full?.repeat_n, 4);
    assert.equal(full?.request_id, 'req-9');
    assert.equal(full?.date_time, undefined);
    assert.equal(full?.log_application.message, 'parse_str(): Passing null');

    memory.remember(full!);
    memory.remember({ ...log('3'), fp: 'f3' });
    assert.equal(memory.resolve({ repeat: { fp: 'f2', n: 1 } }), null);
});

test('repeats: merging counts occurrences, distinct requests and keeps the first time', () => {
    const first = mergeRepeat(undefined, 1000, 'req-1', 2000, 1, 'req-1');
    const second = mergeRepeat(first, 0, 'ignored', 5000, 3, 'req-2');

    assert.deepEqual(first, { count: 2, first: 1000, requests: 1, last_request: 'req-1', times: [1000, 2000] });
    assert.equal(second.count, 5);
    assert.equal(second.first, 1000);
    assert.equal(second.requests, 2);
    assert.deepEqual(repeatBuckets(second, 5000, 4), [1, 1, 0, 1]);
});

test('repeats: the same dump reached another way is not a repeat, for a value and for a trace card', () => {
    const from = (type: string, caller: string) => ({
        type,
        [type]: { dump: 5000 },
        code_snippet: [
            { file: '/shop/app/Price.php', line: 16 },
            { file: caller, line: 17 }
        ]
    });

    for (const type of ['dump', 'trace']) {
        assert.equal(localFingerprint(from(type, '/shop/app/Order.php')), localFingerprint(from(type, '/shop/app/Order.php')));
        assert.notEqual(localFingerprint(from(type, '/shop/app/Order.php')), localFingerprint(from(type, '/shop/app/Cart.php')));
    }
});
