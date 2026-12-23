import type { InstalledTheme } from '../theme';
import type { AppIcon } from './app-icon';
import type { CodeFontId, CodeFontSize, UiFontId } from './code-font';

export interface Shortcut {
    label: string;
    originalValue: string;
    keys: string;
}

export interface Shortcuts {
    clear_all: Shortcut;
    clear_screen: Shortcut;
    always_on_top: Shortcut;
    global_search: Shortcut;
}

export interface Settings {
    version: string;
    theme: string;
    language: string;
    check_for_updates: string;
    beta_channel: boolean;
    auto_launch: string;
    menu_bar_mode: boolean;
    scroll_direction: 'top' | 'bottom';
    ide_handler: string;
    shortcuts: Shortcuts;
    dump_order: 'normal' | 'reversed';
    screen_layout: 'horizontal' | 'vertical';
    show_screen_icons: boolean;
    app_icon: AppIcon;
    ui_font: UiFontId;
    code_font: CodeFontId;
    code_font_size: CodeFontSize;
    window_width: number;
    window_height: number;
    /** macOS: last window position, restored at launch. */
    window_x?: number;
    window_y?: number;
    show_pause_button: boolean;
    show_ssh_button: boolean;
    limit_dumps: number;
    mcp_enabled: boolean;
    mcp_default_on: boolean;
    mcp_port: number;
    limit_laravel_logs: number;
    memory_guard_enabled: boolean;
    memory_soft_mb: number;
    memory_hard_mb: number;
    tail_log_enabled: boolean;
    tail_log_max_size_mb: number;
    custom_css: string;
    /** Themes from the store, applied as data-theme="ld-<id>". */
    installed_themes: InstalledTheme[];
    /** Last time the account was confirmed Pro; Pro themes survive 2 days offline from here. */
    pro_themes_verified_at?: number | null;
    show_badge_count: boolean;
    use_theme_layout: boolean;
    split_pane_screen?: string | null;
    split_pane_orientation?: 'vertical' | 'horizontal';
    split_pane_size?: number;
    grouped_by_time: boolean;
    display_last_log: boolean;
    mcp_limit_payload_objects?: number;
    window_blur: boolean;
    window_blur_mode: 'fullscreen-ui' | 'hud' | 'sidebar' | 'under-window' | 'mica' | 'tabbed' | 'acrylic';
    window_blur_opacity: number;
    window_opacity: number;
    show_dump_notifications: boolean;
    survey_invite_dismissed: number;
    /** Required in X-LaraDumps-Token from anything that is not a local page on this machine. Never synced. */
    server_token: string;
}
