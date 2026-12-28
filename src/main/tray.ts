import { app, BrowserWindow, ipcMain, Menu, MenuItemConstructorOptions, nativeImage, NativeImage, Tray } from 'electron';
import path from 'path';
import { isMac } from './platform';
import { onDumpReceived, serverStatus } from './http-server';
import { mcpRunning } from './mcp-manager';
import { getSettings } from './settings';
import { sshTunnel } from './ssh';
import { xdebugState } from './xdebug';
import { isUserDump, statusClickAction, statusRows, StatusRow, Tone, trayCount } from './tray-status';

let tray: Electron.Tray;

let lastDumpAt: number | undefined;
let lastDump: { id: string; screen: string; project?: string } | null = null;
let unseen = 0;
let hibernating = false;
let project = '';
let paused: boolean | undefined;
let lens: boolean | undefined;

export const getTrayBounds = (): Electron.Rectangle | undefined => tray?.getBounds();

export const isHibernating = (): boolean => hibernating;

let trayTitle = '';

const setUnseen = (count: number): void => {
    unseen = count;
    const title = trayCount(count);
    if (!tray || title === trayTitle) return;
    trayTitle = title;
    tray.setTitle(title);
};

const TONE_COLORS: Record<Tone, [number, number, number]> = {
    ok: [52, 199, 89],
    warn: [255, 149, 0],
    bad: [255, 59, 48],
    off: [142, 142, 147]
};

const dots = new Map<Tone, NativeImage>();

const dot = (tone: Tone): NativeImage => {
    const cached = dots.get(tone);
    if (cached) return cached;
    const size = 24;
    const radius = 7;
    const [r, g, b] = TONE_COLORS[tone];
    const pixels = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const distance = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
            const alpha = Math.max(0, Math.min(1, radius + 0.5 - distance));
            const i = (y * size + x) * 4;
            pixels[i] = Math.round(b * alpha);
            pixels[i + 1] = Math.round(g * alpha);
            pixels[i + 2] = Math.round(r * alpha);
            pixels[i + 3] = Math.round(255 * alpha);
        }
    }
    const image = nativeImage.createFromBitmap(pixels, { width: size, height: size, scaleFactor: 2 });
    dots.set(tone, image);
    return image;
};

const reveal = (window: BrowserWindow): void => {
    if (window.isDestroyed()) return;
    window.show();
    window.focus();
};

const onStatusClick = (row: StatusRow, window: BrowserWindow, revealDump: (id: string, screen: string, project?: string) => void): void => {
    const action = statusClickAction(row.label, Boolean(lastDump), lens !== undefined);
    if (action === 'reveal-dump' && lastDump) revealDump(lastDump.id, lastDump.screen, lastDump.project);
    else if (action === 'toggle-lens' && !window.isDestroyed()) window.webContents.send('menu:action', 'lens');
    else reveal(window);
};

const buildMenu = (window: BrowserWindow, revealDump: (id: string, screen: string, project?: string) => void): Menu => {
    const settings = getSettings();
    const server = serverStatus();
    const rows = statusRows(
        {
            listening: server.listening,
            hibernating,
            listenError: server.error,
            paused,
            lastDumpAt,
            lens,
            mcp: { enabled: Boolean(settings.mcp_enabled), running: mcpRunning(), port: settings.mcp_port || 3002 },
            xdebug: xdebugState(),
            ssh: sshTunnel()
        },
        Date.now()
    );

    const template: MenuItemConstructorOptions[] = [
        { label: `LaraDumps ${app.getVersion()}`, enabled: false },
        ...(project ? [{ label: project, enabled: false }] : []),
        { type: 'separator' },
        { label: 'Status', enabled: false },
        ...rows.map(
            (row): MenuItemConstructorOptions => ({
                label: `${row.label}: ${row.detail}`,
                icon: dot(row.tone),
                click: () => onStatusClick(row, window, revealDump)
            })
        ),
        { type: 'separator' },
        {
            label: 'Hibernate',
            type: 'checkbox',
            checked: hibernating,
            toolTip: 'Only ds() dumps reach the app. Observers are dropped and nothing raises the window.',
            click: () => {
                hibernating = !hibernating;
            }
        },
        { type: 'separator' },
        { label: 'Open LaraDumps', click: () => reveal(window) },
        { label: 'Quit LaraDumps', accelerator: 'Command+Q', registerAccelerator: false, click: () => app.quit() }
    ];

    return Menu.buildFromTemplate(template);
};

export const init = async (window: BrowserWindow, revealDump: (id: string, screen: string, project?: string) => void) => {
    if (!isMac) return;

    onDumpReceived((arg) => {
        const content = arg.content ?? {};
        if (typeof content.application_path === 'string' && content.application_path) {
            project = path.basename(content.application_path);
        }
        if (!isUserDump(arg.type) || typeof content.id !== 'string') return;
        lastDumpAt = Date.now();
        lastDump = {
            id: content.id,
            screen: content.to_screen?.screen_name || 'home',
            project: content.application_path
        };
        if (!window.isDestroyed() && !window.isFocused()) setUnseen(unseen + 1);
    });

    window.on('focus', () => setUnseen(0));

    ipcMain.on('menu:state', (_event, state: { paused?: unknown; lens?: unknown }) => {
        if (typeof state?.paused === 'boolean') paused = state.paused;
        if (typeof state?.lens === 'boolean') lens = state.lens;
        else if (state?.lens === null) lens = undefined;
    });

    const iconPath: string = path.join(app.getAppPath(), 'src/img/icon@2x.png');
    tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }));
    tray.setToolTip('LaraDumps');

    const open = () => tray.popUpContextMenu(buildMenu(window, revealDump));
    tray.on('click', open);
    tray.on('right-click', open);
};
