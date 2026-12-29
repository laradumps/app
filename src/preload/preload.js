import { contextBridge, ipcRenderer, webFrame } from 'electron';
import { assertChannel } from './bridge.js';

const dispatchers = new Map();

const raw = {
    send(channel, ...args) {
        assertChannel('send', channel);
        ipcRenderer.send(channel, ...args);
    },
    invoke(channel, ...args) {
        assertChannel('invoke', channel);
        return ipcRenderer.invoke(channel, ...args);
    },
    sendSync(channel, ...args) {
        assertChannel('sendSync', channel);
        return ipcRenderer.sendSync(channel, ...args);
    },
    listen(channel, dispatcher) {
        assertChannel('receive', channel);
        if (dispatchers.has(channel)) return;
        const wrapped = (_event, ...args) => dispatcher({}, ...args);
        dispatchers.set(channel, wrapped);
        ipcRenderer.on(channel, wrapped);
    },
    unlisten(channel) {
        assertChannel('receive', channel);
        const wrapped = dispatchers.get(channel);
        if (!wrapped) return;
        dispatchers.delete(channel);
        ipcRenderer.off(channel, wrapped);
    }
};

contextBridge.exposeInMainWorld('__ldIpc', raw);
contextBridge.exposeInMainWorld('__ldPlatform', process.platform);
contextBridge.exposeInMainWorld('__ldStoreBuild', Boolean(process.windowsStore || process.env.SNAP));
contextBridge.exposeInMainWorld('appZoom', {
    set(factor) {
        webFrame.setZoomFactor(Number(factor));
    }
});
