export const APP_ICONS = ['classic', 'carbon', 'call', 'console'] as const;
export type AppIcon = (typeof APP_ICONS)[number];

export const appIcon = (stored: unknown): AppIcon =>
    APP_ICONS.includes(stored as AppIcon) ? (stored as AppIcon) : 'classic';
