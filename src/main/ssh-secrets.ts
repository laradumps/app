import { SEALED, type ConnectionConfig } from '../shared/types/ssh.ts';

export interface Vault {
    isEncryptionAvailable(): boolean;
    encryptString(text: string): Buffer;
    decryptString(sealed: Buffer): string;
}

type Secrets = Partial<Pick<ConnectionConfig, 'password' | 'passphrase'>>;

const mapSecrets = <T extends Secrets>(config: T, change: (secret: string) => string): T => ({
    ...config,
    ...(config.password ? { password: change(config.password) } : {}),
    ...(config.passphrase ? { passphrase: change(config.passphrase) } : {})
});

export const sealSecrets = <T extends Secrets>(config: T, vault: Vault): T =>
    vault.isEncryptionAvailable()
        ? mapSecrets(config, (secret) =>
              secret.startsWith(SEALED) ? secret : SEALED + vault.encryptString(secret).toString('base64')
          )
        : config;

export const openSecrets = <T extends Secrets>(config: T, vault: Vault): T =>
    mapSecrets(config, (secret) => {
        if (!secret.startsWith(SEALED)) return secret;
        try {
            return vault.decryptString(Buffer.from(secret.slice(SEALED.length), 'base64'));
        } catch {
            return '';
        }
    });
