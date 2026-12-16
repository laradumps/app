import assert from 'node:assert/strict';
import test from 'node:test';
import { BAR_HEIGHT } from './useLensPersistence.ts';
import { clampDrawerHeight, nextResizedPanelWidth } from './useLensResize.ts';

test('clampDrawerHeight enforces BAR_HEIGHT floor and 85% viewport ceiling', () => {
    assert.equal(clampDrawerHeight(995, 1000), BAR_HEIGHT);
    assert.equal(clampDrawerHeight(600, 1000), 400);
    assert.equal(clampDrawerHeight(50, 1000), 850);
});

test('nextResizedPanelWidth computes delta from right-docked edge and clamps to bounds', () => {
    assert.equal(nextResizedPanelWidth(256, 1000, 900, 1400), 356);
    assert.equal(nextResizedPanelWidth(256, 1000, 1200, 1400), 200);
    assert.equal(nextResizedPanelWidth(256, 1000, 100, 1400), 700);
});
