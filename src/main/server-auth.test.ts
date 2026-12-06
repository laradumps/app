import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SERVER_TOKEN, isAllowed } from './server-auth.ts';

const token = 'a'.repeat(64);

test('loopback without origin or from a local page needs no token', () => {
    assert.equal(isAllowed({ remote: '127.0.0.1', token }), true);
    assert.equal(isAllowed({ remote: '::ffff:127.0.0.1', origin: 'http://localhost:5173', token }), true);
    assert.equal(isAllowed({ remote: '::1', origin: 'https://shop.test', token }), true);
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'http://app.localhost', token }), true);
});

test('a website open in the browser cannot post to the local port', () => {
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'https://evil.example', token }), false);
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'null', token }), false);
});

test('another host needs the token', () => {
    assert.equal(isAllowed({ remote: '172.17.0.2', token }), false);
    assert.equal(isAllowed({ remote: '172.17.0.2', token, header: 'b'.repeat(64) }), false);
    assert.equal(isAllowed({ remote: '172.17.0.2', token, header: 'short' }), false);
    assert.equal(isAllowed({ remote: '172.17.0.2', token, header: token }), true);
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'https://evil.example', token, header: token }), true);
});

test('an empty token never matches', () => {
    assert.equal(isAllowed({ remote: '10.0.0.5', token: '', header: '' }), false);
});

test('the default token works from Docker but not from a website', () => {
    const token = DEFAULT_SERVER_TOKEN;
    assert.equal(isAllowed({ remote: '172.17.0.2', token, header: token }), true);
    assert.equal(isAllowed({ remote: '172.17.0.2', origin: 'https://shop.test', token, header: token }), true);
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'https://evil.example', token, header: token }), false);
    assert.equal(isAllowed({ remote: '127.0.0.1', origin: 'null', token, header: token }), false);
});
