import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyHeroTopOffset } from './emptyHeroOffset.ts';

test('keeps the hero at the same distance from the stage top with or without a header', () => {
    const stageHeight = 580;
    const noHeader = emptyHeroTopOffset(stageHeight, 0);
    const denseHeader = emptyHeroTopOffset(stageHeight, 36);
    const fullHeader = emptyHeroTopOffset(stageHeight, 40);

    assert.equal(noHeader, 206);
    assert.equal(36 + denseHeader, noHeader);
    assert.equal(40 + fullHeader, noHeader);
});

test('clamps the top offset when the stage is short', () => {
    assert.equal(emptyHeroTopOffset(240, 0), 24);
    assert.equal(emptyHeroTopOffset(240, 36), 24);
});
