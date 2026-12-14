import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SERVER_TOKEN, isAllowed, isContainerAddress } from './server-auth.ts';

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

test('a request from another machine with the default token is refused', () => {
    const token = DEFAULT_SERVER_TOKEN;
    for (const remote of ['192.168.1.23', '::ffff:192.168.0.10', '10.0.0.5', '100.64.1.2', 'fe80::1', '8.8.8.8', '']) {
        assert.equal(isAllowed({ remote, token, header: token }), false, remote);
    }
    assert.equal(isAllowed({ remote: '127.0.0.1', token, header: token }), true);
    assert.equal(isAllowed({ remote: '::ffff:192.168.65.1', token, header: token }), true);
    assert.equal(isAllowed({ remote: '192.168.1.23', token: 'c'.repeat(32), header: 'c'.repeat(32) }), true);
});

test('container ranges are Docker bridges, WSL2 and Docker Desktop only', () => {
    assert.equal(isContainerAddress('172.16.0.1'), true);
    assert.equal(isContainerAddress('172.31.255.2'), true);
    assert.equal(isContainerAddress('172.32.0.1'), false);
    assert.equal(isContainerAddress('172.15.0.1'), false);
    assert.equal(isContainerAddress('192.168.65.3'), true);
    assert.equal(isContainerAddress('192.168.66.3'), false);
    assert.equal(isContainerAddress('10.0.0.1'), false);
    assert.equal(isContainerAddress(undefined), false);
});
