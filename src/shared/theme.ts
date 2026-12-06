// Themes are data, never code. The app checks every payload itself.
// The CSS is wrapped in [data-theme="ld-<id>"] { ... }, so braces must balance or a theme could leave its scope.

export type InstalledTheme = {
    id: string;
    name: string;
    version: string;
    premium: boolean;
    colors: Record<string, string>;
    css: string;
    layout?: ThemeLayout;
};

export type ThemeLayout = {
    tabs?: 'top' | 'side' | 'taskbar';
    dump?: 'card' | 'window' | 'group' | 'row';
    menubar?: boolean;
    statusbar?: 'default' | 'panels' | 'keys';
    chrome?: 'native' | 'classic';
    sidebar?: 'buddies';
    cli?: boolean;
};

const LAYOUT_VALUES = {
    tabs: ['top', 'side', 'taskbar'],
    dump: ['card', 'window', 'group', 'row'],
    statusbar: ['default', 'panels', 'keys'],
    chrome: ['native', 'classic'],
    sidebar: ['buddies']
} as const;

/** Compatibility presets while the catalog API is rolling out the layout field. */
const THEME_LAYOUT_PRESETS: Record<string, ThemeLayout> = {
    'Taskbar 2001': { menubar: true, dump: 'window', chrome: 'classic' },
    'Bevel 95': { menubar: true, dump: 'group', statusbar: 'panels', chrome: 'classic' },
    'Text Mode 90': { menubar: true, dump: 'row', statusbar: 'keys', chrome: 'classic' },
    'Scrapbook 2004': { menubar: true, dump: 'window', chrome: 'classic' },
    'Buddy 2005': { menubar: true, dump: 'window', chrome: 'classic', sidebar: 'buddies' },
    Terminal: { cli: true }
};

/** Keeps only the closed layout vocabulary understood by this app version. */
export function parseThemeLayout(value: unknown): ThemeLayout | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;

    const source = value as Record<string, unknown>;
    const layout: ThemeLayout = {};

    for (const key of Object.keys(LAYOUT_VALUES) as (keyof typeof LAYOUT_VALUES)[]) {
        const candidate = source[key];
        if ((LAYOUT_VALUES[key] as readonly unknown[]).includes(candidate)) {
            Object.assign(layout, { [key]: candidate });
        }
    }
    if (typeof source.menubar === 'boolean') layout.menubar = source.menubar;
    if (typeof source.cli === 'boolean') layout.cli = source.cli;

    return Object.keys(layout).length ? layout : undefined;
}

/** A server-provided layout wins; presets keep existing nostalgic themes useful during API rollout. */
export function themeLayout(theme: Pick<InstalledTheme, 'name' | 'layout'> | undefined): ThemeLayout {
    if (!theme) return {};
    return parseThemeLayout(theme.layout) ?? THEME_LAYOUT_PRESETS[theme.name] ?? {};
}

export const MAX_CSS_BYTES = 51200;

// Crockford base32 ULID, lowercased so one id has one spelling.
const THEME_ID = /^[0-9a-hjkmnp-tv-z]{26}$/i;
const THEME_LINK = /^laradumps:\/\/theme\/install\?id=([0-9a-hjkmnp-tv-z]{26})$/i;
const COLOR_NAME = /^--[a-z0-9-]{1,64}$/;
const COLOR_VALUE = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?|oklch)\((?:[0-9.%\s,/+-]|deg)+\))$/i;

// Anything that loads a resource or runs script. A backslash could spell any of these as a CSS escape.
const CSS_BANNED: [string, string][] = [
    ['\\', 'backslashes'],
    ['@import', '@import'],
    ['javascript:', 'javascript: URLs'],
    ['expression(', 'expression()'],
    ['image-set(', 'image-set()'],
    ['src(', 'src()'],
    ['</style', '</style']
];

/** Only the exact install link; anything else from the OS is ignored. */
export function themeIdFromLink(url: string): string | null {
    return THEME_LINK.exec(url)?.[1].toLowerCase() ?? null;
}

/** "Install by id" accepts the link or the bare id. */
export function themeIdFromInput(input: string): string | null {
    const text = input.trim();
    return themeIdFromLink(text) ?? (THEME_ID.test(text) ? text.toLowerCase() : null);
}

export function colorErrors(colors: unknown): string[] {
    if (!colors || typeof colors !== 'object' || Array.isArray(colors))
        return ['colors must be an object of CSS custom properties'];

    return Object.entries(colors).flatMap(([name, value]) => {
        if (!COLOR_NAME.test(name)) return [`color name ${JSON.stringify(name)} is not a CSS custom property`];
        if (typeof value !== 'string' || value.length > 64 || !COLOR_VALUE.test(value))
            return [`color ${name} must be #hex, rgb(), hsl() or oklch()`];
        return [];
    });
}

export function cssErrors(css: unknown): string[] {
    if (typeof css !== 'string') return ['css must be a string'];
    if (new TextEncoder().encode(css).length > MAX_CSS_BYTES) return ['css is limited to 50 KB'];

    const lower = css.toLowerCase();
    const errors = CSS_BANNED.filter(([needle]) => lower.includes(needle)).map(
        ([, label]) => `css may not contain ${label}`
    );

    // url() only for inline data, so @font-face and backgrounds never reach the network.
    if (/url\(\s*(?!['"]?data:)/.test(lower)) errors.push('css may only use url(data:...)');
    if (!balanced(css)) errors.push('css has unbalanced braces, quotes or comments');

    return errors;
}

/** Braces outside strings and comments never close more than they open and end at zero. */
function balanced(css: string): boolean {
    let depth = 0;

    for (let i = 0; i < css.length; i++) {
        const char = css[i];

        if (char === '/' && css[i + 1] === '*') {
            const end = css.indexOf('*/', i + 2);
            if (end === -1) return false;
            i = end + 1;
        } else if (char === '"' || char === "'") {
            const end = css.indexOf(char, i + 1);
            // A newline ends a CSS string early (bad-string), which would shift everything after it.
            if (end === -1 || /[\r\n\f]/.test(css.slice(i + 1, end))) return false;
            i = end;
        } else if (char === '{') {
            depth++;
        } else if (char === '}' && --depth < 0) {
            return false;
        }
    }

    return depth === 0;
}

/** Checks a payload from GET /v1/themes/{id} and keeps only the known fields. */
export function parseTheme(data: unknown, expectedId: string): { theme: InstalledTheme } | { errors: string[] } {
    if (!data || typeof data !== 'object') return { errors: ['theme must be an object'] };
    const { id, name, version, premium, colors, css, layout } = data as Record<string, unknown>;

    const errors = [
        ...(id === expectedId ? [] : ['theme id does not match the link']),
        ...(typeof name === 'string' && name.length > 0 && name.length <= 64
            ? []
            : ['name must be 1 to 64 characters']),
        ...(typeof version === 'string' && version.length <= 32 ? [] : ['version must be a short string']),
        ...(typeof premium === 'boolean' ? [] : ['premium must be true or false']),
        ...colorErrors(colors),
        ...cssErrors(css)
    ];
    if (errors.length) return { errors };

    return {
        theme: {
            id: id as string,
            name: name as string,
            version: version as string,
            premium: premium as boolean,
            colors: { ...(colors as Record<string, string>) },
            css: css as string,
            ...(parseThemeLayout(layout) ? { layout: parseThemeLayout(layout) } : {})
        }
    };
}

export type StoreTheme = {
    id: string;
    name: string;
    description: string;
    author: string;
    premium: boolean;
    downloads: number;
    colors: Record<string, string>;
};

const shortText = (value: unknown, max: number): string => (typeof value === 'string' ? value.slice(0, max) : '');

/** Checks GET /v1/themes for the store grid. Rows that fail are dropped; installs still go through parseTheme. */
export function parseThemeCatalog(data: unknown): StoreTheme[] {
    const rows = (data as { data?: unknown } | null)?.data;
    if (!Array.isArray(rows)) return [];

    return rows.flatMap((row) => {
        if (!row || typeof row !== 'object') return [];
        const { id, name, description, author, premium, downloads, colors } = row as Record<string, unknown>;
        if (typeof id !== 'string' || themeIdFromInput(id) !== id) return [];
        if (typeof name !== 'string' || name.length === 0 || name.length > 64) return [];
        if (colorErrors(colors).length) return [];
        return [
            {
                id,
                name,
                description: shortText(description, 200),
                author: shortText(author, 64),
                premium: premium === true,
                downloads: typeof downloads === 'number' && downloads >= 0 ? Math.floor(downloads) : 0,
                colors: { ...(colors as Record<string, string>) }
            }
        ];
    });
}

export const themeName = (id: string): string => `ld-${id}`;

/** The stylesheet for one installed theme, scoped to its own data-theme. Run parseTheme first. */
export function themeCss(theme: InstalledTheme): string {
    const vars = Object.entries(theme.colors).map(([name, value]) => `    ${name}: ${value};`);
    return `[data-theme="${themeName(theme.id)}"] {\n${vars.join('\n')}\n${theme.css}\n}`;
}

const CUSTOM_SIZE = /^-?(?:\d+|\d*\.\d+)(?:px|rem|em|%)?$/;
const CUSTOM_DECLARATION = /(--[a-z0-9-]{1,64}|color-scheme)\s*:\s*([^;{}]+?)\s*(?=[;}])/gi;

/**
 * The custom theme's stylesheet. Free keeps only its variables (colors, radius, sizes, color-scheme), so a
 * pasted store theme loses the rules that make it; Pro keeps the whole CSS. Unsafe CSS is dropped either way.
 */
export function customThemeCss(css: unknown, fullCss: boolean): string {
    if (typeof css !== 'string' || cssErrors(css).length) return '';
    if (fullCss) return css;

    const vars = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(CUSTOM_DECLARATION)].flatMap(([, name, value]) => {
        if (name.toLowerCase() === 'color-scheme') {
            const scheme = value.replace(/["']/g, '').toLowerCase();
            return scheme === 'light' || scheme === 'dark' ? [`    color-scheme: ${scheme};`] : [];
        }
        return COLOR_VALUE.test(value) || CUSTOM_SIZE.test(value) ? [`    ${name}: ${value};`] : [];
    });

    return vars.length ? `[data-theme="custom"] {\n${vars.join('\n')}\n}` : '';
}

/** How long Pro themes keep working while the account cannot be checked (offline, 5xx). */
export const PRO_THEME_OFFLINE_GRACE_MS = 2 * 24 * 60 * 60 * 1000;

export type ProThemeAccount = { signedIn: boolean; checked: boolean; isPro: boolean };

/**
 * Pro themes need a Pro account. `checked` false means the account could not be loaded (offline):
 * keep them until the grace runs out since the last time Pro was confirmed. Never confirmed means no grace: a Free
 * account must not keep Pro themes left on this computer while `/v1/me` is loading or failing.
 */
export function proThemeVerdict(
    account: ProThemeAccount,
    verifiedAt: number | null | undefined,
    now: number
): 'verified' | 'grace' | 'remove' {
    if (!account.signedIn) return 'remove';
    if (account.checked) return account.isPro ? 'verified' : 'remove';
    if (verifiedAt == null) return 'remove';
    return now - verifiedAt > PRO_THEME_OFFLINE_GRACE_MS ? 'remove' : 'grace';
}
