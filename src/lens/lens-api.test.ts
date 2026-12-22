import test from 'node:test';
import assert from 'node:assert/strict';
import { validPage } from './lens-api.ts';

test('only a page id made by the package is accepted', () => {
    const id = '0123456789abcdef'.repeat(2);
    assert.equal(validPage(id), id);

    for (const page of [
        `../../../storage/avatar.json?${id}`,
        `${id}/..`,
        `${id}\n`,
        id.toUpperCase(),
        '..',
        '',
        null,
        undefined,
        [id]
    ]) {
        assert.equal(validPage(page), null);
    }
});
