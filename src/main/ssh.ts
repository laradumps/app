import { AcceptConnection, Client, ConnectConfig, TcpConnectionDetails } from 'ssh2';
import { readFileSync } from 'fs';
import { app, dialog, ipcMain, Notification } from 'electron';
import path from 'path';
import net from 'net';
import { serverToken } from './settings';
import { ConnectionConfig } from '../shared/types/ssh';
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
                verifyHostKey(connectionConfig.host, connectionConfig.port || 22, key).then(verify, () => verify(false));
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

    async forwardIn(port: number): Promise<void> {
        return new Promise((resolve, reject) => {
            this.conn
                .forwardIn('localhost', port, (err: unknown) => {
                    if (err) {
                        reject(err);
                    }
                    resolve();
                })
                .on('tcp connection', (info: TcpConnectionDetails, accept: AcceptConnection) => {
                    // Forward the connection to the local application
                    const stream = accept();
                    const localSocket = net.connect(port, '127.0.0.1', () => {
                        let buffer = '';
                        let expectedLength = 0;

                        stream.on('data', async (data: Buffer) => {
                            try {
                                buffer += data.toString();

                                if (expectedLength === 0) {
                                    const contentLengthMatch = buffer.match(/Content-Length:\s*(\d+)/);
                                    if (contentLengthMatch) {
                                        expectedLength = parseInt(contentLengthMatch[1], 10);
                                    }
                                }

                                const jsonStartIndex = buffer.indexOf('{');
                                if (expectedLength > 0 && buffer.length >= expectedLength + jsonStartIndex) {
                                    const jsonString = buffer.substring(
                                        jsonStartIndex,
                                        jsonStartIndex + expectedLength
                                    );

                                    // A v5 frame from the remote package: every item opens on this connection's screen.
                                    const frame = JSON.parse(jsonString);
                                    for (const item of Array.isArray(frame?.items) ? frame.items : []) {
                                        if (item?.type === 'patch') continue;
                                        item.ui = { ...item.ui, screen: this.name, ...(this.newWindow ? { window: true } : {}) };
                                    }

                                    await fetch(`http://${info.destIP}:${info.destPort}/v5/ingest`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json', 'X-LaraDumps-Token': serverToken() },
                                        body: JSON.stringify(frame)
                                    });

                                    buffer = buffer.substring(jsonStartIndex + expectedLength);
                                    expectedLength = 0;
                                }
                            } catch (postError) {
                                new Notification({
                                    title: 'SSH',
                                    body: 'Error sending HTTP POST'
                                }).show();
                                console.error('Error sending HTTP POST:', postError);
                            }
                        });

                        localSocket.pipe(stream);
                    });

                    localSocket.on('error', (err) => {
                        console.error('Local socket error:', err);
                        stream.end();
                    });
                });
        });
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
};

export const connect = async (event: any, config: any, data: any = {}) => {
    sshClient = new SSHClient(config);
    try {
        await sshClient.connect();

        if (data.notify) {
            new Notification({
                title: 'Connected',
                body: config.host
            }).show();
        }
        event.reply('ssh:connect-response', {
            connected: true,
            data: data,
            config: config
        });
    } catch (error: any) {
        handleConnectionFailed(event, config, error, data);
    } finally {
        sshClient.disconnect();
    }
};

export const listen = async (event: any, config: ConnectionConfig) => {
    sshClient = new SSHClient(config);
    try {
        await sshClient.connect();
        await sshClient.forwardIn(9191);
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
