import assert from 'node:assert/strict';
import test from 'node:test';
import { isOverlayPayload } from './overlay-payload.ts';

test('accepts the rgba colors and bar height the renderer sends', () => {
    assert.ok(isOverlayPayload({ color: 'rgba(0, 0, 0, 0)', symbolColor: 'rgba(26, 26, 26, 1)', height: 40 }));
    assert.ok(isOverlayPayload({ color: 'rgba(243, 243, 243, 0.85)', symbolColor: 'rgba(255, 255, 255, 1)', height: 30 }));
});

test('rejects anything else', () => {
    assert.equal(isOverlayPayload(null), false);
    assert.equal(isOverlayPayload({ color: 'red', symbolColor: 'rgba(0, 0, 0, 1)', height: 40 }), false);
    assert.equal(isOverlayPayload({ color: 'rgba(0, 0, 0, 0)', symbolColor: 'rgba(0, 0, 0, 1)', height: 400 }), false);
    assert.equal(isOverlayPayload({ color: 'rgba(0, 0, 0, 0)', symbolColor: 'rgba(0, 0, 0, 1)', height: NaN }), false);
    assert.equal(isOverlayPayload({ color: 'rgba(0, 0, 0, 0)', symbolColor: 'url(x)', height: 40 }), false);
});
