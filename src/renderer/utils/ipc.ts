import type { Ref } from 'vue';
import { ipc } from '@/ipc/client';

export function checkApplicationPath(content: { application_path?: string }, currentPath: Ref<string>): void {
    if (content.application_path && currentPath.value !== content.application_path) {
        ipc.send('storage.check', { applicationPath: content.application_path, received: true });
        currentPath.value = content.application_path;
    }
}

export function sendToScreenWindow(screen: string, project: string, data: Record<string, any>): void {
    ipc.send('send-screen-window-update', { screen, project, ...data });
}

export function openNewScreenWindow(screen: string, project: string, data: Record<string, any>): void {
    ipc.send('screen-window:show', { screen, project, ...data });
}
