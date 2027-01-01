type Item = Record<string, unknown>;

const isItem = (value: unknown): value is Item => !!value && typeof value === 'object' && !Array.isArray(value);

export const hasOnlyScope = ({ type, code_snippet: frames }: Item): boolean =>
    type !== 'trace' && Array.isArray(frames) && frames.length === 1 && isItem(frames[0]) && 'vars' in frames[0];
