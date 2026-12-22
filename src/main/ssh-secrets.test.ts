import test from 'node:test';
import assert from 'node:assert/strict';
import { openSecrets, sealSecrets, type Vault } from './ssh-secrets.ts';

const flip = (bytes: Buffer) => Buffer.from(bytes.map((byte) => byte ^ 0x5a));
const vault = (available = true): Vault => ({
    isEncryptionAvailable: () => available,
    encryptString: (text) => flip(Buffer.from(text)),
    decryptString: (sealed) => flip(sealed).toString()
});
const config = { host: 'example.com', password: 'hunter2', passphrase: 'chave é 🔑' };

test('sealed secrets leave no plain text and open back to the same values', () => {
    const sealed = sealSecrets(config, vault());

    assert.equal(sealed.host, 'example.com');
    assert.ok(!JSON.stringify(sealed).includes('hunter2'));
    assert.ok(!JSON.stringify(sealed).includes('chave'));
    assert.deepEqual(openSecrets(sealed, vault()), config);
});

test('a sealed secret is never sealed twice and empty ones stay empty', () => {
    const sealed = sealSecrets(config, vault());

    assert.deepEqual(sealSecrets(sealed, vault()), sealed);
    assert.deepEqual(sealSecrets({ password: '', passphrase: undefined }, vault()), {
        password: '',
        passphrase: undefined
    });
});

test('connections still work without a system keychain and with secrets saved by an older version', () => {
    assert.deepEqual(sealSecrets(config, vault(false)), config);
    assert.deepEqual(openSecrets(config, vault()), config);
});

test('a secret this machine cannot open reads as empty', () => {
    const broken = { ...vault(), decryptString: () => assert.fail('wrong key') };

    assert.equal(openSecrets(sealSecrets(config, vault()), broken).password, '');
});
