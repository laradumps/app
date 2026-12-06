/// <reference types="vite/client" />

declare module '*.vue' {
    const component: import('vue').DefineComponent<Record<string, any>, Record<string, any>, any>;
    export default component;
    export const notifyAjax: (id: string) => void;
    export const notifyLivewire: (entry: any, trigger?: any) => void;
}
