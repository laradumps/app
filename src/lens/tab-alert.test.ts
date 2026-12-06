import assert from 'node:assert/strict';
import test from 'node:test';
import { alertTitle } from './tab-alert.ts';

test('the title counts unseen requests and blinks what they brought', () => {
    assert.equal(alertTitle({ requests: 0, dumps: 0, errors: 0 }, true), 'LaraDumps Lens');
    assert.equal(alertTitle({ requests: 3, dumps: 2, errors: 1 }, false), '(3) LaraDumps Lens');
    assert.equal(alertTitle({ requests: 3, dumps: 2, errors: 1 }, true), '● 3 requests, 2 dumps, 1 error');
    assert.equal(alertTitle({ requests: 1, dumps: 0, errors: 0 }, true), '● 1 request');
});
