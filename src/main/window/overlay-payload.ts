const RGBA = /^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (?:0|1|0?\.\d{1,3})\)$/;

/** The renderer sends the bar's height (CSS px) and the theme's colors whenever the theme or the bar changes. */
export const isOverlayPayload = (value: unknown): value is { color: string; symbolColor: string; height: number } => {
    if (!value || typeof value !== 'object') return false;
    const { color, symbolColor, height } = value as Record<string, unknown>;

    return (
        typeof color === 'string' &&
        RGBA.test(color) &&
        typeof symbolColor === 'string' &&
        RGBA.test(symbolColor) &&
        typeof height === 'number' &&
        Number.isFinite(height) &&
        height >= 20 &&
        height <= 80
    );
};
