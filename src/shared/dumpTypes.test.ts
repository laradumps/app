import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUMP_TYPES, defaultScreen, fieldRows, isDumpType } from './dumpTypes.ts';
import { RECEIVE } from '../preload/channels.js';

test('every registry type is a channel the renderer may receive', () => {
    const missing = Object.keys(DUMP_TYPES).filter((type) => !RECEIVE.includes(type));
    assert.deepEqual(missing, []);
});

test('default screen comes from the registry, home otherwise', () => {
    assert.equal(defaultScreen('log_application'), 'logs');
    assert.equal(defaultScreen('brain'), 'brain');
    assert.equal(defaultScreen('http'), 'http');
    assert.equal(defaultScreen('dump'), 'home');
    assert.equal(isDumpType('gate'), false);
    assert.equal(isDumpType('command'), false);
    assert.equal(isDumpType('cache'), false);
    assert.equal(isDumpType('schedule'), false);
    assert.equal(isDumpType('livewire'), false);
    assert.equal(isDumpType('table_v2'), false);
    assert.equal(isDumpType('toString'), false);
});

test('field rows title-case keys and drop empty values', () => {
    assert.deepEqual(fieldRows({ exit_code: 0, user: null, key: 'a' }), [
        ['Exit code', 0],
        ['Key', 'a']
    ]);
    assert.deepEqual(fieldRows([1, 2]), []);
});
