import { app, BrowserWindow, ipcMain, Menu, shell, type MenuItemConstructorOptions, type NativeImage } from 'electron';
import { blankIcon, projectIcon } from './project-icon';
import { clampPopupX } from '../shared/menu-popup';

const action = (name: string) => (_item: unknown, window?: BrowserWindow) => {
    if (name === 'lens') {
        for (const win of BrowserWindow.getAllWindows()) {
            if (!win.isDestroyed()) win.webContents.send('menu:action', name);
        }
        return;
    }
    (window ?? BrowserWindow.getFocusedWindow())?.webContents.send('menu:action', name);
};

async function getMenuTemplate() {
    const menuTemplate = [
        {
            label: 'Menu',
            submenu: [
                {
                    label: 'Version: ' + app.getVersion(),
                    enabled: false
                },
                {
                    label: 'About LaraDumps',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://github.com/laradumps/app');
                    }
                },
                {
                    type: 'separator'
                },
                {
                    label: 'Quit LaraDumps',
                    accelerator: process.platform === 'darwin' ? 'Command+Q' : 'Ctrl+Q',
                    click: () => {
                        app.quit();
                    }
                }
            ]
        },
        {
            label: 'Help',
            submenu: [
                {
                    label: 'Documentation',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://laradumps.dev');
                    }
                },
                {
                    type: 'separator'
                },
                {
                    label: 'Desktop Releases',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://github.com/laradumps/app/releases');
                    }
                },
                {
                    label: 'Laravel Package',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://github.com/laradumps/laradumps');
                    }
                },
                {
                    label: 'Core Package',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://github.com/laradumps/laradumps-core');
                    }
                },
                {
                    type: 'separator'
                },
                {
                    label: 'Sponsors',
                    click: async (): Promise<void> => {
                        await shell.openExternal('https://github.com/sponsors/luanfreitasdev');
                    }
                }
            ]
        }
    ];

    if (process.platform === 'darwin') {
        // macOS: the standard app, Edit, View and Window menus (HIG). The app menu keeps its title from the bundle.
        // No Window › Close (⌘W): closing the main window quits LaraDumps today.
        menuTemplate.splice(0, 1, {
            label: app.name,
            submenu: [
                menuTemplate[0].submenu[1],
                menuTemplate[0].submenu[0],
                { type: 'separator' },
                {
                    label: 'Settings…',
                    accelerator: 'Command+,',
                    click: (_item: unknown, window?: BrowserWindow) => window?.webContents.send('menu:open-settings')
                },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit', label: 'Quit LaraDumps' }
            ]
        } as any);
        menuTemplate.splice(
            1,
            0,
            {
                label: 'Edit',
                submenu: [
                    { role: 'undo' },
                    { role: 'redo' },
                    { type: 'separator' },
                    { role: 'cut' },
                    { role: 'copy' },
                    { role: 'paste' },
                    { role: 'pasteAndMatchStyle' },
                    { role: 'delete' },
                    { role: 'selectAll' },
                    { type: 'separator' },
                    { label: 'Find…', accelerator: 'Command+F', click: action('find') }
                ]
            } as any,
            {
                label: 'View',
                submenu: [
                    {
                        id: 'pause',
                        label: 'Pause Dumps',
                        type: 'checkbox',
                        accelerator: 'Command+P',
                        click: action('pause')
                    },
                    { id: 'saved', label: 'Saved Dumps', click: action('saved') },
                    { type: 'separator' },
                    { label: 'Environments', submenu: dynamicSubmenu(dynamicItems.environments) },
                    { label: 'SSH', submenu: dynamicSubmenu(dynamicItems.ssh) },
                    { id: 'xdebug', label: 'Xdebug', type: 'checkbox', click: action('xdebug') },
                    { id: 'lens', label: 'Lens', type: 'checkbox', enabled: false, click: action('lens') },
                    { type: 'separator' },
                    { label: 'Clear All Screens', click: action('clear-all') },
                    { type: 'separator' },
                    { label: 'Actual Size', accelerator: 'Command+0', click: action('zoom-reset') },
                    { label: 'Zoom In', accelerator: 'Command+Plus', click: action('zoom-in') },
                    { label: 'Zoom Out', accelerator: 'Command+-', click: action('zoom-out') },
                    { type: 'separator' },
                    { role: 'togglefullscreen' }
                ]
            } as any,
            {
                label: 'Window',
                submenu: [
                    { role: 'minimize' },
                    { role: 'zoom' },
                    { type: 'separator' },
                    { id: 'always-on-top', label: 'Always on Top', type: 'checkbox', click: action('always-on-top') },
                    { type: 'separator' },
                    { role: 'front' }
                ]
            } as any
        );
    }

    return menuTemplate;
}

type MenuState = {
    paused?: boolean;
    alwaysOnTop?: boolean;
    hasSaved?: boolean;
    xdebug?: boolean;
    lens?: boolean | null;
};
const STATE_KEYS: (keyof MenuState)[] = ['paused', 'alwaysOnTop', 'hasSaved', 'xdebug', 'lens'];
type PopupItem = {
    id?: string;
    label?: string;
    checked?: boolean;
    enabled?: boolean;
    separator?: boolean;
    accelerator?: string;
    submenu?: PopupItem[];
    projectIcon?: string;
    state?: keyof MenuState;
};

const buildItems = (
    list: PopupItem[],
    onClick: (id: string) => void,
    icons: Map<string, NativeImage | null> = new Map()
): MenuItemConstructorOptions[] =>
    list.slice(0, 200).map((item) =>
        item?.separator
            ? { type: 'separator' as const }
            : Array.isArray(item?.submenu)
              ? {
                    label: String(item.label ?? ''),
                    enabled: item.enabled !== false,
                    submenu: buildItems(item.submenu, onClick, icons)
                }
              : {
                    label: String(item?.label ?? ''),
                    type:
                        item?.checked === undefined && !STATE_KEYS.includes(item?.state as keyof MenuState)
                            ? ('normal' as const)
                            : ('checkbox' as const),
                    checked: STATE_KEYS.includes(item?.state as keyof MenuState)
                        ? lastState[item.state as keyof MenuState] === true
                        : item?.checked === true,
                    enabled: item?.enabled !== false,
                    accelerator: typeof item?.accelerator === 'string' ? item.accelerator : undefined,
                    registerAccelerator: false,
                    icon: (item?.projectIcon && icons.get(item.projectIcon)) || undefined,
                    click: () => onClick(String(item?.id ?? ''))
                }
    );

const dynamicItems: { ssh: PopupItem[]; environments: PopupItem[] } = { ssh: [], environments: [] };
let lastState: MenuState = {};

const dynamicSubmenu = (items: PopupItem[]) =>
    items.length
        ? buildItems(items, (id) => BrowserWindow.getFocusedWindow()?.webContents.send('menu:action', id))
        : [{ label: 'No project open', enabled: false }];

const applyState = (menu: Menu, state: MenuState) => {
    const pause = menu.getMenuItemById('pause');
    const pin = menu.getMenuItemById('always-on-top');
    const saved = menu.getMenuItemById('saved');
    const xdebug = menu.getMenuItemById('xdebug');
    const lens = menu.getMenuItemById('lens');
    if (pause && typeof state.paused === 'boolean') pause.checked = state.paused;
    if (pin && typeof state.alwaysOnTop === 'boolean') pin.checked = state.alwaysOnTop;
    if (saved && typeof state.hasSaved === 'boolean') saved.enabled = state.hasSaved;
    if (xdebug && typeof state.xdebug === 'boolean') xdebug.checked = state.xdebug;
    if (lens) {
        if (typeof state.lens === 'boolean') {
            lens.enabled = true;
            lens.checked = state.lens;
        } else if (state.lens === null) {
            lens.enabled = false;
            lens.checked = false;
        }
    }
};

let ipcReady = false;

function registerMenuIpc() {
    if (ipcReady) return;
    ipcReady = true;

    ipcMain.on('menu:state', (_event, state: MenuState & { ssh?: PopupItem[]; environments?: PopupItem[] }) => {
        if (!state || typeof state !== 'object') return;
        const { ssh, environments, ...flags } = state;
        lastState = { ...lastState, ...flags };
        if (Array.isArray(ssh) || Array.isArray(environments)) {
            if (Array.isArray(ssh)) dynamicItems.ssh = ssh;
            if (Array.isArray(environments)) dynamicItems.environments = environments;
            createMenu();
            return;
        }
        const menu = Menu.getApplicationMenu();
        if (menu) applyState(menu, lastState);
    });

    ipcMain.handle(
        'menu:popup',
        async (event, payload: { items?: PopupItem[]; x?: number; right?: number; y?: number }) => {
            const items = Array.isArray(payload?.items) ? payload.items.slice(0, 200) : [];
            const window = BrowserWindow.fromWebContents(event.sender);
            if (!window || items.length === 0) return null;
            const paths = items
                .map((item) => item?.projectIcon)
                .filter((value): value is string => typeof value === 'string');
            const icons = new Map(
                await Promise.all(paths.map(async (value) => [value, await projectIcon(value)] as const))
            );
            if ([...icons.values()].some(Boolean))
                for (const [key, icon] of icons) if (!icon) icons.set(key, blankIcon());

            const [contentWidth, contentHeight] = window.getContentSize();
            const x = clampPopupX({ x: payload?.x, right: payload?.right, contentWidth, items });
            const y = Number.isFinite(payload?.y)
                ? Math.round(Math.max(8, Math.min(payload.y as number, Math.max(8, contentHeight - 40))))
                : undefined;

            return new Promise<string | null>((resolve) => {
                const menu = Menu.buildFromTemplate(buildItems(items, (id) => resolve(id), icons));
                menu.popup({
                    window,
                    x,
                    y,
                    callback: () => setTimeout(() => resolve(null), 100)
                });
            });
        }
    );
}

async function createMenu() {
    const menuTemplate = await getMenuTemplate();

    const menu = Menu.buildFromTemplate(menuTemplate);
    applyState(menu, lastState);
    Menu.setApplicationMenu(menu);
    registerMenuIpc();
}

export { createMenu };
