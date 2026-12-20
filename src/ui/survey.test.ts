import assert from 'node:assert/strict';
import test from 'node:test';
import { surveyVisible } from './survey.ts';

test('survey invite shows until its last day and never after a dismiss', () => {
    assert.equal(surveyVisible(0, new Date(2026, 11, 20)), true);
    assert.equal(surveyVisible(undefined, new Date(2027, 0, 15, 23, 59)), true);
    assert.equal(surveyVisible(0, new Date(2027, 0, 16, 0, 0)), false);
    assert.equal(surveyVisible(1, new Date(2026, 11, 20)), false);
});
