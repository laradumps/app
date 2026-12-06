import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fingerprint, hostId, hostKeyStatus, readKnownHosts, trustHost } from './ssh-host-keys.ts';

test('fingerprint matches ssh-keygen -l', () => {
    const key = Buffer.from('AAAAC3NzaC1lZDI1NTE5AAAAIA2zyDrVrd2chDpNON44b17Zym4H3p1r3wmMmpBtnYE9', 'base64');
    assert.equal(fingerprint(key), 'SHA256:OpapXE+LcTAfIRBiHyambkJnncThsBwjaYjOV/MTY4s');
});

test('a host is new, then trusted, then changed when its key differs', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'known-hosts-')), 'ssh-known-hosts.json');
    const id = hostId('example.com', 2222);

    assert.equal(hostKeyStatus(readKnownHosts(file), id, 'SHA256:a'), 'new');
    trustHost(file, id, 'SHA256:a');
    assert.equal(hostKeyStatus(readKnownHosts(file), id, 'SHA256:a'), 'trusted');
    assert.equal(hostKeyStatus(readKnownHosts(file), id, 'SHA256:b'), 'changed');
    assert.equal(hostKeyStatus(readKnownHosts(file), hostId('example.com'), 'SHA256:a'), 'new');
});

test('a broken file reads as no known hosts', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'known-hosts-')), 'ssh-known-hosts.json');
    fs.writeFileSync(file, '[1, 2');
    assert.deepEqual(readKnownHosts(file), {});
});
