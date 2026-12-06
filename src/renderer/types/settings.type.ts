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
    scroll_direction: 'top' | 'bottom';
    ide_handler: string;
    shortcuts: Shortcuts;
    dump_order: 'normal' | 'reversed';
    screen_layout: 'horizontal' | 'vertical';
    show_screen_icons: boolean;
    window_width: number;
    window_height: number;
    show_pause_button: boolean;
    show_ssh_button: boolean;
    show_variable_type: boolean;
    limit_dumps: number;
    limit_laravel_queries: number;
    mcp_enabled: boolean;
    mcp_port: number;
    limit_laravel_logs: number;
    limit_laravel_jobs: number;
    memory_guard_enabled: boolean;
    memory_soft_mb: number;
    memory_hard_mb: number;
    tail_log_enabled: boolean;
    tail_log_max_size_mb: number;
    custom_css: string;
    show_badge_count: boolean;
    show_context: boolean;
    split_pane_screen?: string | null;
    split_pane_orientation?: 'vertical' | 'horizontal';
    split_pane_size?: number;
    grouped_by_time: boolean;
    display_last_log: boolean;
    mcp_limit_payload_objects?: number;
    window_blur: boolean;
    window_blur_mode: 'fullscreen-ui' | 'hud' | 'sidebar' | 'under-window';
    window_blur_opacity: number;
    window_opacity: number;
    show_dump_notifications: boolean;
}
