const DATE = '\u0000date';

export const pack = (value: unknown): string =>
    JSON.stringify(value, function (key, item) {
        const original = this[key];
        return original instanceof Date ? { [DATE]: original.getTime() } : item;
    });

export const unpack = (text: string): any =>
    JSON.parse(text, (_key, item) =>
        item && typeof item === 'object' && (typeof item[DATE] === 'number' || item[DATE] === null)
            ? new Date(item[DATE] ?? NaN)
            : item
    );
