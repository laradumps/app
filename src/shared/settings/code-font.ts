export type UiFontId =
    'geist' | 'inter' | 'plus-jakarta' | 'system' | 'geist-mono' | 'jetbrains-mono' | 'ibm-plex-mono' | 'fira-code';

export type CodeFontId = 'geist-mono' | 'jetbrains-mono' | 'ibm-plex-mono' | 'fira-code' | 'system';

export const CODE_FONT_SIZES = [11, 12, 13, 14] as const;

export type CodeFontSize = (typeof CODE_FONT_SIZES)[number];

export interface FontOption<T extends string> {
    id: T;
    label: string;
    stack: string;
    kind?: 'pair' | 'mono' | 'system';
}

const systemSansStack = (platform: string): string => {
    if (platform === 'darwin') return "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif";
    if (platform === 'win32') return "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif";
    return 'system-ui, -apple-system, sans-serif';
};

const systemMonoStack = (platform: string): string => {
    if (platform === 'darwin') return "ui-monospace, 'SF Mono', Menlo, monospace";
    if (platform === 'win32') return "'Cascadia Mono', Consolas, ui-monospace, monospace";
    return 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
};

export const UI_FONT_OPTIONS: FontOption<UiFontId>[] = [
    { id: 'geist', label: 'Geist', stack: "'Geist Variable', 'Geist'", kind: 'pair' },
    { id: 'inter', label: 'Inter', stack: "'Inter Variable', 'Inter'", kind: 'pair' },
    {
        id: 'plus-jakarta',
        label: 'Plus Jakarta Sans',
        stack: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans'",
        kind: 'pair'
    },
    { id: 'system', label: 'System', stack: '', kind: 'system' },
    { id: 'geist-mono', label: 'Geist Mono', stack: "'Geist Mono Variable', 'Geist Mono'", kind: 'mono' },
    {
        id: 'jetbrains-mono',
        label: 'JetBrains Mono',
        stack: "'JetBrains Mono Variable', 'JetBrains Mono'",
        kind: 'mono'
    },
    { id: 'ibm-plex-mono', label: 'IBM Plex Mono', stack: "'IBM Plex Mono'", kind: 'mono' },
    { id: 'fira-code', label: 'Fira Code', stack: "'Fira Code Variable', 'Fira Code'", kind: 'mono' }
];

export const CODE_FONT_OPTIONS: FontOption<CodeFontId>[] = [
    { id: 'geist-mono', label: 'Geist Mono', stack: "'Geist Mono Variable', 'Geist Mono'" },
    { id: 'jetbrains-mono', label: 'JetBrains Mono', stack: "'JetBrains Mono Variable', 'JetBrains Mono'" },
    { id: 'ibm-plex-mono', label: 'IBM Plex Mono', stack: "'IBM Plex Mono'" },
    { id: 'fira-code', label: 'Fira Code', stack: "'Fira Code Variable', 'Fira Code'" },
    { id: 'system', label: 'System', stack: '' }
];

export const resolveUiFontId = (value: unknown): UiFontId => {
    const match = UI_FONT_OPTIONS.find((option) => option.id === value);
    return match ? match.id : 'geist';
};

export const codeFontForUi = (value: unknown): CodeFontId => {
    const id = resolveUiFontId(value);
    if (id === 'system') return 'system';
    if (id === 'geist-mono' || id === 'jetbrains-mono' || id === 'ibm-plex-mono' || id === 'fira-code') return id;
    return 'geist-mono';
};

export const resolveUiFontStack = (value: unknown, platform: string): string => {
    const id = resolveUiFontId(value);
    if (id === 'system') return systemSansStack(platform);
    const option = UI_FONT_OPTIONS.find((item) => item.id === id)!;
    return `${option.stack}, ${systemSansStack(platform)}`;
};

export const resolveCodeFontId = (value: unknown): CodeFontId => {
    const match = CODE_FONT_OPTIONS.find((option) => option.id === value);
    return match ? match.id : 'geist-mono';
};

export const resolveCodeFontStack = (value: unknown, platform: string): string => {
    const id = resolveCodeFontId(value);
    if (id === 'system') return systemMonoStack(platform);
    const option = CODE_FONT_OPTIONS.find((item) => item.id === id)!;
    return `${option.stack}, ${systemMonoStack(platform)}`;
};

export const defaultCodeFontSize = (platform: string): CodeFontSize => (platform === 'win32' ? 13 : 12);

export const resolveCodeFontSize = (value: unknown, platform: string): CodeFontSize => {
    if (typeof value === 'number' && (CODE_FONT_SIZES as readonly number[]).includes(value)) {
        return value as CodeFontSize;
    }
    return defaultCodeFontSize(platform);
};

export const resolveFontOffsetPx = (value: unknown, platform: string): number =>
    resolveCodeFontSize(value, platform) - defaultCodeFontSize(platform);
