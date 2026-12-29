export {};

type IpcListener = (event: any, ...args: any[]) => void;

declare global {
    interface Window {
        __ldPlatform?: string;
        __ldStoreBuild?: boolean;
        __ldIpc: {
            send(channel: string, ...args: any[]): void;
            invoke(channel: string, ...args: any[]): Promise<any>;
            sendSync(channel: string, ...args: any[]): any;
            listen(channel: string, dispatcher: IpcListener): void;
            unlisten(channel: string): void;
        };
        ipcRenderer: {
            send(channel: string, ...args: any[]): void;
            invoke(channel: string, ...args: any[]): Promise<any>;
            on(channel: string, listener: IpcListener): () => void;
            once(channel: string, listener: IpcListener): () => void;
            off(channel: string, listener: IpcListener): void;
            removeListener(channel: string, listener: IpcListener): void;
            removeAllListeners(channel: string): void;
        };
        appZoom: {
            set(factor: number): void;
        };
    }
}
