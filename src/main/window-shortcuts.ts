import { app } from 'electron';
import { acceleratorMatcher, type KeyInput } from '../shared/accelerator';

const shortcuts = new Map<string, { matches: (input: KeyInput) => boolean; run: () => void }>();

app.on('browser-window-created', (_event, window) => {
    window.webContents.on('before-input-event', (_event, input) => {
        if (input.type === 'keyUp') return;
        for (const { matches, run } of shortcuts.values()) {
            if (matches(input)) return run();
        }
    });
});

/** Runs when the keys are pressed in any focused window of the app. */
export const setWindowShortcut = (id: string, accelerator: string, run: () => void): void => {
    shortcuts.set(id, { matches: acceleratorMatcher(accelerator, process.platform === 'darwin'), run });
};

export const removeWindowShortcut = (id: string): boolean => shortcuts.delete(id);
