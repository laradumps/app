import { createIpcApi } from '@ui/ipc/ipc-api';

// The browser viewer has no preload: every send/listen is a no-op and invoke resolves null.
const noop = { send() {}, invoke: async () => null, listen() {}, unlisten() {} };

window.ipcRenderer = createIpcApi(window.__ldIpc ?? noop);
