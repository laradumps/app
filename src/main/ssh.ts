import { AcceptConnection, Client, ConnectConfig, TcpConnectionDetails } from 'ssh2';
import { readFileSync } from 'fs';
import { app, dialog, ipcMain, Notification, safeStorage } from 'electron';
import path from 'path';
import { dumpPorts, serverToken } from './settings';
import { ConnectionConfig } from '../shared/types/ssh';
import { createRelay } from './ssh-relay';
import { appPort } from '../shared/server-ports';
import { openSecrets, sealSecrets } from './ssh-secrets';
import { fingerprint, hostId, hostKeyStatus, readKnownHosts, trustHost } from './ssh-host-keys';

const knownHostsFile = () => path.join(app.getPath('userData'), 'ssh-known-hosts.json');

const verifyHostKey = async (host: string, port: number, key: Buffer): Promise<boolean> => {
    const id = hostId(host, port);
    const print = fingerprint(key);
    const known = readKnownHosts(knownHostsFile());
    const status = hostKeyStatus(known, id, print);
    if (status === 'trusted') return true;

    const { response } =
        status === 'new'
            ? await dialog.showMessageBox({
                  type: 'question',
                  buttons: ['Trust and connect', 'Cancel'],
                  defaultId: 0,
                  cancelId: 1,
                  title: 'LaraDumps',
                  message: `Trust ${host}?`,
                  detail: `This is the first connection to ${id}. Check that its host key matches before you trust it.\n\nKey fingerprint: ${print}`
              })
            : await dialog.showMessageBox({
                  type: 'warning',
                  buttons: ['Cancel', 'Trust the new key'],
                  defaultId: 0,
                  cancelId: 0,
                  title: 'LaraDumps',
                  message: `The host key of ${host} changed`,
                  detail: `Someone may be intercepting this connection, or the server was reinstalled. Connect only if you expected this change.\n\nSaved key: ${known[id]}\nNew key: ${print}`
              });

    const trusted = status === 'new' ? response === 0 : response === 1;
    if (trusted) trustHost(knownHostsFile(), id, print);
    return trusted;
};

class SSHClient {
    private readonly config: ConnectConfig;
    private conn: Client;
    private isConnected: boolean;
    private readonly name: string;
    private readonly newWindow: boolean;

    constructor(connectionConfig: any) {
        this.config = {
            host: connectionConfig.host,
            port: connectionConfig.port,
            username: connectionConfig.username,
            password: '',
            privateKey: '',
            passphrase: '',
            authHandler: undefined,
            hostVerifier: (key: Buffer, verify: (valid: boolean) => void) => {
                verifyHostKey(connectionConfig.host, connectionConfig.port || 22, key).then(verify, () =>
                    verify(false)
                );
            }
        };

        this.name = connectionConfig.name;
        this.newWindow = connectionConfig.new_window;

        if (connectionConfig.auth_type === 'password' && connectionConfig.password) {
            this.config.password = connectionConfig.password;
        }
        if (connectionConfig.auth_type === 'key' && connectionConfig.private_key) {
            try {
                this.config.privateKey = readFileSync(connectionConfig.private_key, 'utf8');
                this.config.passphrase = connectionConfig.passphrase;
            } catch (error: any) {
                //
            }
            this.config.authHandler = ['publickey'];
        }
        this.conn = new Client();
        this.isConnected = false;
    }

    async connect(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.conn
                .on('ready', () => {
                    this.isConnected = true;
                    resolve();
                })
                .on('error', (err) => {
                    reject(err);
                })
                .connect(this.config);
        });
    }

    async forwardIn(ports: number[]): Promise<void> {
        const options = { token: serverToken, screen: this.name, newWindow: this.newWindow };
        const relay = createRelay({ port: () => appPort.current, ...options });
        this.conn.on('tcp connection', (_info: TcpConnectionDetails, accept: AcceptConnection) => {
            relay.emit('connection', accept());
        });

        const forward = (port: number) =>
            new Promise<void>((resolve, reject) => {
                this.conn.forwardIn('localhost', port, (err: unknown) => (err ? reject(err) : resolve()));
            });
        const results = await Promise.allSettled(ports.map(forward));
        const failed = results.filter((result) => result.status === 'rejected');
        if (failed.length === results.length) throw failed[0].reason;
    }

    disconnect() {
        if (this.isConnected) {
            this.conn.end();
            this.isConnected = false;
        }
    }
}

let sshClient: SSHClient | null = null;
let tunnel: string | null = null;

export const sshTunnel = (): string | null => tunnel;

export const init = async () => {
    ipcMain.on('ssh:connect', connect);
    ipcMain.on('ssh:listen', listen);
    ipcMain.on('ssh:disconnect', disconnect);
    ipcMain.handle('ssh:seal', (_event, configs: ConnectionConfig[]) =>
        configs.map((config) => sealSecrets(config, safeStorage))
    );
};

export const connect = async (event: any, config: any, data: any = {}) => {
    const client = new SSHClient(openSecrets(config, safeStorage));
    try {
        await client.connect();

        if (data.notify) {
            new Notification({
                title: 'Connected',
                body: config.host
            }).show();
        }
        event.reply('ssh:connect-response', {
            connected: true,
            data: data,
            config: sealSecrets(config, safeStorage)
        });
    } catch (error: any) {
        handleConnectionFailed(event, config, error, data);
    } finally {
        client.disconnect();
    }
};

export const listen = async (event: any, config: ConnectionConfig) => {
    sshClient?.disconnect();
    tunnel = null;
    sshClient = new SSHClient(openSecrets(config, safeStorage));
    try {
        await sshClient.connect();
        await sshClient.forwardIn(dumpPorts());
        tunnel = config.name || config.host;
        event.reply('ssh:listen-response', {
            connected: true,
            id: config.id
        });
    } catch (error: any) {
        event.reply('ssh:listen-response', {
            connected: false,
            id: config.id
        });
        new Notification({
            title: 'Error',
            body: error.message ?? 'Connection to the server failed'
        }).show();
    }
};

export const disconnect = async (event: any) => {
    tunnel = null;
    if (sshClient) {
        sshClient.disconnect();
    }
};

const handleConnectionFailed = (event: any, config: any, error: any, data: object = {}) => {
    new Notification({
        title: 'Error',
        body: error.message
    }).show();
    event.reply('ssh:connect-response', {
        connected: false,
        data: data,
        config: config
    });
};
