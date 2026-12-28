import { INVOKE, RECEIVE, RECEIVE_PREFIXES, SEND, SEND_PREFIXES, SEND_SYNC } from './channels.js';

const SETS = {
    send: new Set(SEND),
    sendSync: new Set(SEND_SYNC),
    invoke: new Set(INVOKE),
    receive: new Set(RECEIVE)
};

const PREFIXES = {
    send: SEND_PREFIXES,
    sendSync: [],
    invoke: [],
    receive: RECEIVE_PREFIXES
};

export function assertChannel(kind, channel) {
    if (typeof channel === 'string' && SETS[kind].has(channel)) return;

    const prefixes = PREFIXES[kind] ?? [];
    if (typeof channel === 'string') {
        for (const prefix of prefixes) {
            if (channel.startsWith(prefix) && channel.length > prefix.length) return;
        }
    }

    throw new Error(`IPC channel not allowed: ${channel}`);
}
