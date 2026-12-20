import assert from 'node:assert/strict';
import test from 'node:test';
import { varLabel } from './helpers.ts';

test('varLabel keeps variable prefixes and plain constants, hides positional fallbacks', () => {
    assert.equal(varLabel('$user'), '$user');
    assert.equal(varLabel('PHP_VERSION'), 'PHP_VERSION');
    assert.equal(varLabel('$user->posts()->count()'), '$user->posts()->count()');
    assert.equal(varLabel('new Foo'), 'new Foo');
    assert.equal(varLabel('arg0'), null);
    assert.equal(varLabel('arg3'), null);
    assert.equal(varLabel(''), null);
    assert.equal(varLabel(undefined), null);
    assert.equal(varLabel("['id' => 42"), null);
    assert.equal(varLabel("'plain'"), null);
    assert.equal(varLabel('"plain"'), null);
    assert.equal(varLabel('1042'), null);
    assert.equal(varLabel('-1'), null);
    assert.equal(varLabel('true'), null);
    assert.equal(varLabel('NULL'), null);
    assert.equal(varLabel('trueValue'), 'trueValue');
});
