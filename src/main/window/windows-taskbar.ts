import { app, BrowserWindow, ipcMain, nativeImage, type NativeImage } from 'electron';
import { ICONS, paintIcon, SIZE } from './taskbar-icons';

const images = new Map<keyof typeof ICONS, NativeImage>();
const image = (name: keyof typeof ICONS): NativeImage => {
    if (!images.has(name))
        images.set(name, nativeImage.createFromBitmap(paintIcon(ICONS[name]), { width: SIZE, height: SIZE }));
    return images.get(name)!;
};

const ACTION_ARG = '--ld-action=';
const ACTIONS = ['pause', 'clear-all'];

export function windowsTaskbar(getWindow: () => BrowserWindow | undefined) {
    const isWindows = process.platform === 'win32';
    let paused = false;
    const send = (name: string) => getWindow()?.webContents.send('menu:action', name);

    const thumbar = () => {
        const window = getWindow();
        if (!isWindows || !window || window.isDestroyed()) return;
        window.setThumbarButtons([
            {
                tooltip: paused ? 'Resume dumps' : 'Pause dumps',
                icon: image(paused ? 'play' : 'pause'),
                click: () => send('pause')
            },
            { tooltip: 'Clear all screens', icon: image('clear'), click: () => send('clear-all') }
        ]);
    };

    if (isWindows) {
        ipcMain.on('menu:state', (_event, state: { paused?: unknown }) => {
            if (typeof state?.paused !== 'boolean' || state.paused === paused) return;
            paused = state.paused;
            thumbar();
        });
        app.setUserTasks(
            [
                ['pause', 'Pause or resume dumps'],
                ['clear-all', 'Clear all screens']
            ].map(([action, title]) => ({
                program: process.execPath,
                arguments: `${ACTION_ARG}${action}`,
                iconPath: process.execPath,
                iconIndex: 0,
                title,
                description: title
            }))
        );
    }

    return {
        thumbar,
        badge(count: number) {
            const window = getWindow();
            if (!isWindows || !window || window.isDestroyed()) return;
            window.setOverlayIcon(count > 0 ? image('dot') : null, count > 0 ? `${count} new dumps` : '');
        },
        runAction(argv: string[]): boolean {
            const action = argv.find((arg) => arg.startsWith(ACTION_ARG))?.slice(ACTION_ARG.length);
            if (!action || !ACTIONS.includes(action)) return false;
            send(action);
            return true;
        }
    };
}
