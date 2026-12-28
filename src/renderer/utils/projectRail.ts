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
