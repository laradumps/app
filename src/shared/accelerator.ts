const KEY_CODES: Record<string, string> = {
    ...Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => [letter, `Key${letter}`])),
    ...Object.fromEntries([...'0123456789'].map((digit) => [digit, `Digit${digit}`])),
    ...Object.fromEntries(Array.from({ length: 24 }, (_, index) => [`F${index + 1}`, `F${index + 1}`])),
    '-': 'Minus',
    '=': 'Equal',
    '[': 'BracketLeft',
    ']': 'BracketRight',
    ';': 'Semicolon',
    "'": 'Quote',
    '`': 'Backquote',
    ',': 'Comma',
    '.': 'Period',
    '/': 'Slash',
    '\\': 'Backslash',
    Space: 'Space',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Return: 'Enter',
    Escape: 'Escape',
    Up: 'ArrowUp',
    Down: 'ArrowDown',
    Left: 'ArrowLeft',
    Right: 'ArrowRight',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown'
};

const CODE_BY_KEY = new Map(Object.entries(KEY_CODES).map(([key, code]) => [key.toLowerCase(), code]));
CODE_BY_KEY.set('enter', 'Enter').set('esc', 'Escape').set('tab', 'Tab').set('plus', 'NumpadAdd');

const KEY_BY_CODE = new Map(Object.entries(KEY_CODES).map(([key, code]) => [code, key]));

type Modifier = 'control' | 'alt' | 'shift' | 'meta';

const MODIFIERS: Record<string, (isMac: boolean) => Modifier | null> = {
    commandorcontrol: (isMac) => (isMac ? 'meta' : 'control'),
    cmdorctrl: (isMac) => (isMac ? 'meta' : 'control'),
    command: (isMac) => (isMac ? 'meta' : null),
    cmd: (isMac) => (isMac ? 'meta' : null),
    super: () => 'meta',
    meta: () => 'meta',
    control: () => 'control',
    ctrl: () => 'control',
    option: (isMac) => (isMac ? 'alt' : null),
    altgr: () => 'alt',
    alt: () => 'alt',
    shift: () => 'shift'
};

export type KeyInput = Record<Modifier, boolean> & { key: string; code: string };

/** Compares a pressed key with an Electron accelerator, by the character or by the physical key. */
export function acceleratorMatcher(accelerator: string, isMac: boolean): (input: KeyInput) => boolean {
    const invalid = () => new Error(`Invalid accelerator: "${accelerator}"`);
    const tokens = accelerator.split('+').map((token) => token.trim().toLowerCase());
    const key = tokens.pop();
    if (!key || key in MODIFIERS || (key.length > 1 && !CODE_BY_KEY.has(key))) throw invalid();

    const wanted = new Set<Modifier>();
    for (const token of tokens) {
        if (!Object.hasOwn(MODIFIERS, token)) throw invalid();
        const modifier = MODIFIERS[token](isMac);
        if (!modifier) return () => false;
        wanted.add(modifier);
    }

    const code = CODE_BY_KEY.get(key);
    const character = key === 'plus' ? '+' : key;

    return (input) =>
        (['control', 'alt', 'shift', 'meta'] as const).every((modifier) => input[modifier] === wanted.has(modifier)) &&
        (input.key.toLowerCase() === character || (code !== undefined && input.code === code));
}

/** The accelerator for a pressed key, or null while only modifiers are down. */
export function acceleratorFromEvent(
    event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
    isMac: boolean
): string | null {
    const key = KEY_BY_CODE.get(event.code);
    if (!key) return null;

    return [
        event.ctrlKey && 'Control',
        event.altKey && 'Alt',
        event.shiftKey && 'Shift',
        event.metaKey && (isMac ? 'CommandOrControl' : 'Super'),
        key
    ]
        .filter(Boolean)
        .join('+');
}
