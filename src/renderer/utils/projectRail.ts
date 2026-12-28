export const projectInitials = (name: string): string => {
    const words = name.split(/[\s._-]+/).filter(Boolean);
    const letters =
        words.length > 1 ? words.slice(0, 2).map((word) => [...word][0]) : [...(words[0] ?? '?')].slice(0, 2);
    return letters.join('').toUpperCase();
};

type Keys = Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'code'>;

export const railShortcutIndex = (event: Keys, mac: boolean): number => {
    const [held, other] = mac ? [event.ctrlKey, event.altKey] : [event.altKey, event.ctrlKey];
    if (!held || other || event.metaKey || event.shiftKey) return -1;
    const digit = /^Digit([1-9])$/.exec(event.code);
    return digit ? Number(digit[1]) - 1 : -1;
};

export const projectName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

export const orderRail = (paths: string[], order: string[]): string[] => {
    const rank = (path: string) => {
        const index = order.indexOf(projectName(path));
        return index === -1 ? order.length : index;
    };
    return [...paths].sort((a, b) => rank(a) - rank(b));
};

export const moveTo = (paths: string[], path: string, index: number): string[] => {
    const others = paths.filter((other) => other !== path);
    const at = Math.min(Math.max(index, 0), others.length);
    return [...others.slice(0, at), path, ...others.slice(at)];
};
