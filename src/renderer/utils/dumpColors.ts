export const DUMP_COLORS = ['red', 'orange', 'blue', 'green', 'black', 'gray'];

export const COLOR_DOT: Record<string, string> = {
    red: 'bg-error',
    orange: 'bg-warning',
    blue: 'bg-info',
    green: 'bg-success',
    black: 'bg-neutral',
    gray: 'bg-base-content/40'
};

export const filterableColors = (entries: { color?: string }[], active: string[]): string[] => {
    const used = new Set([...entries.map(({ color }) => color), ...active]);
    return DUMP_COLORS.filter((color) => color !== 'gray' && used.has(color));
};
