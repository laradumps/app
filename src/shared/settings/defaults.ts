import { appPlatform } from '../platform';
import { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
    version: '',
    theme: 'dark',
    language: 'en',
    check_for_updates: 'auto_download',
    beta_channel: false,
    ide_handler: 'phpstorm://open?file={filepath}&line={line}',
    auto_launch: 'disabled',
    menu_bar_mode: appPlatform === 'darwin',
    scroll_direction: 'top',
    dump_order: 'normal',
    screen_layout: 'horizontal',
    show_screen_icons: false,
    shortcuts: {
        always_on_top: {
            originalValue: appPlatform === 'darwin' ? '⌥⇧T' : 'Ctrl+Shift+T',
            keys: appPlatform === 'darwin' ? 'Alt+Shift+T' : 'Ctrl+Shift+T',
            label: 'settings.shortcut.alwaysOnTop'
        },
        clear_all: {
            originalValue: appPlatform === 'darwin' ? '⌥⇧K' : 'Ctrl+Shift+K',
            keys: appPlatform === 'darwin' ? 'Alt+Shift+K' : 'Ctrl+Shift+K',
            label: 'settings.shortcut.clear'
        },
        clear_screen: {
            originalValue: appPlatform === 'darwin' ? '⌘L' : 'Ctrl+L',
            keys: 'CommandOrControl+L',
            label: 'settings.shortcut.clearScreen'
        },
        global_search: {
            originalValue: appPlatform === 'darwin' ? '⌘K' : 'Ctrl+K',
            keys: 'CommandOrControl+K',
            label: 'settings.shortcut.globalSearch'
        }
    },
    window_width: 760,
    window_height: 680,
    show_pause_button: true,
    show_ssh_button: true,
    show_variable_type: true,
    limit_dumps: 300,
    mcp_enabled: false,
    mcp_port: 3002,
    limit_laravel_logs: 100,
    split_pane_orientation: 'vertical',
    split_pane_size: 50,
    memory_guard_enabled: true,
    memory_soft_mb: 300,
    memory_hard_mb: 450,
    tail_log_enabled: false,
    tail_log_max_size_mb: 25,
    installed_themes: [],
    use_theme_layout: true,
    custom_css: '/* // Example: \n [data-theme="custom"] .header { \n    background-color: red; \n } \n */',
    show_badge_count: true,
    show_context: true,
    split_pane_screen: null,
    grouped_by_time: true,
    display_last_log: false,
    mcp_limit_payload_objects: 10,
    window_blur: false,
    window_blur_mode: 'under-window',
    window_blur_opacity: 0,
    window_opacity: 100,
    show_dump_notifications: false,
    cloud_redact_keys: [],
    cloud_share_expires_minutes: 10,
    cloud_share_accepted: false,
    cloud_share_hint_min_chars: 4000,
    cloud_share_hint_dismissed: 0,
    cloud_share_hint_shown_at: 0,
    server_token: ''
};
