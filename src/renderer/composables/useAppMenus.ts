import { computed, onMounted, onUnmounted, watch } from 'vue';
import { SPECIAL_ENVIRONMENTS_LIST } from '@/constants';
import { openSettings } from '@/composables/usePages';
import { useObserverSwitches } from '@/composables/useObserverSwitches';
import { useSSHStore } from '@/store/ssh';
import { useXDebug } from '@/store/xdebug';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { useCurrentProject } from '@ui/stores/current-project';
import { useSavedDumpsStore } from '@ui/stores/saved-dumps';
import { useSettingsStore } from '@ui/stores/settings';
import { isOn, lensEnabled, valueAt } from '../../shared/laradumps-yaml';
import { appPlatform } from '../../shared/platform';

type SpecialEnvironment = (typeof SPECIAL_ENVIRONMENTS_LIST)[number];

const LENS_ITEM = '__lens';
const MORE_ACTIONS = ['saved', 'clear-all'];

const isMac = appPlatform === 'darwin';

const menuPosition = (event: Event) => {
    const { x, right, y } = (event as CustomEvent<{ x?: number; right?: number; y?: number }>).detail ?? {};
    return { x, right, y };
};

export function useAppMenus(yamlConfig: () => Record<string, any> | undefined) {
    const nativeSkin = useNativeSkin();
    const settingsStore = useSettingsStore();
    const savedStore = useSavedDumpsStore();
    const currentProjectStore = useCurrentProject();
    const xDebugStore = useXDebug();
    const { setEnvironment, setLens } = useObserverSwitches();
    const hasProject = computed(() => Boolean(currentProjectStore.projectInfo?.path));

    const sshStore = useSSHStore();
    const sshItems = () => [
        ...sshStore.connections.map((connection) => ({
            id: `ssh:listen:${connection.id}`,
            label: connection.name,
            checked: sshStore.listenId === connection.id
        })),
        ...(sshStore.connections.length
            ? [
                  { separator: true },
                  {
                      label: 'Edit Connection',
                      submenu: sshStore.connections.map((connection) => ({
                          id: `ssh:edit:${connection.id}`,
                          label: `${connection.name}…`
                      }))
                  }
              ]
            : []),
        { id: 'ssh:add', label: 'Add Connection…' }
    ];
    const environmentOn = (env: SpecialEnvironment) => isOn(valueAt(yamlConfig(), env.section)?.[env.value]);
    const environmentItems = () =>
        SPECIAL_ENVIRONMENTS_LIST.map((env) => ({
            id: `env:${env.value}`,
            label: env.label,
            checked: environmentOn(env)
        }));
    const lensOn = computed(() => lensEnabled(yamlConfig()));
    const toggleLens = () => setLens(!lensOn.value);
    watch(
        [lensOn, hasProject],
        ([lens, project]) => window.ipcRenderer.send('menu:state', { lens: project ? lens : null }),
        { immediate: true }
    );
    const runMenuItem = (id: string) => {
        const [kind, action, value] = id.split(':');
        if (kind === 'ssh') {
            window.dispatchEvent(new CustomEvent('ld-ssh', { detail: { action, id: Number(value) || undefined } }));
        } else if (kind === 'env') {
            const env = SPECIAL_ENVIRONMENTS_LIST.find((item) => item.value === action);
            if (env) setEnvironment(env, !environmentOn(env));
        }
    };
    const onMenuBarAction = (_event: unknown, id: string) => {
        if (id === 'lens') toggleLens();
        else if (typeof id === 'string') runMenuItem(id);
    };
    watch(
        () => (isMac ? { ssh: sshItems(), environments: hasProject.value ? environmentItems() : [] } : null),
        (items) => items && window.ipcRenderer.send('menu:state', JSON.parse(JSON.stringify(items))),
        { immediate: true, deep: true }
    );
    const openMoreMenu = async (event: Event) => {
        if (!nativeSkin.value) return;
        const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
            ...menuPosition(event),
            items: [
                ...(hasProject.value ? [{ label: 'Environments', submenu: environmentItems() }] : []),
                { id: 'saved', label: 'Saved Dumps', enabled: savedStore.count > 0 },
                { id: 'clear-all', label: 'Clear All Screens' },
                ...(isMac ? [{ separator: true }, { id: 'settings', label: 'Settings…', accelerator: 'Cmd+,' }] : [])
            ]
        });
        if (!picked) return;
        if (picked === 'settings') openSettings();
        else if (MORE_ACTIONS.includes(picked))
            window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: picked }));
        else runMenuItem(picked);
    };

    const openConnectionsMenu = async (event: Event) => {
        const mcpLabel = settingsStore.settings.mcp_enabled
            ? `MCP Server (:${settingsStore.settings.mcp_port || 3002})`
            : 'MCP Server (Off)';
        const picked: string | null = await window.ipcRenderer.invoke('menu:popup', {
            ...menuPosition(event),
            items: [
                { id: 'xdebug', label: 'Xdebug', checked: xDebugStore.active },
                { label: 'SSH', submenu: sshItems() },
                { separator: true },
                { id: '__mcp', label: mcpLabel, checked: Boolean(settingsStore.settings.mcp_enabled) },
                ...(hasProject.value ? [{ id: LENS_ITEM, label: 'Lens', checked: lensOn.value }] : [])
            ]
        });
        if (!picked) return;
        if (picked === LENS_ITEM) toggleLens();
        else if (picked === '__mcp') openSettings('mcp');
        else if (picked === 'xdebug') window.dispatchEvent(new CustomEvent('ld-menu-action', { detail: 'xdebug' }));
        else runMenuItem(picked);
    };

    onMounted(() => {
        window.addEventListener('ld-open-commands', openMoreMenu);
        window.addEventListener('ld-open-connections', openConnectionsMenu);
        window.addEventListener('ld-toggle-lens', toggleLens);
        window.ipcRenderer.on('menu:action', onMenuBarAction);
    });
    onUnmounted(() => {
        window.removeEventListener('ld-open-commands', openMoreMenu);
        window.removeEventListener('ld-open-connections', openConnectionsMenu);
        window.removeEventListener('ld-toggle-lens', toggleLens);
        window.ipcRenderer.removeListener('menu:action', onMenuBarAction);
    });

    return { lensOn, toggleLens };
}
