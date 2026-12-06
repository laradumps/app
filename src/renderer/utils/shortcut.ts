const MAC_ORDER = ['⌃', '⌥', '⇧', '⌘'];

/** Electron accelerator ("CommandOrControl+Shift+X") to the label the platform shows ("⇧⌘X" on macOS, "Ctrl+Shift+X" elsewhere). */
export function beautifyShortcut(keys: string, platform: string): string {
    if (platform !== 'darwin') return keys.replace(/CommandOrControl/g, 'Ctrl').replace(/Control/g, 'Ctrl');

    const parts = keys
        .replace(/CommandOrControl|Command|Cmd/g, '⌘')
        .replace(/Control|Ctrl/g, '⌃')
        .replace(/Shift/g, '⇧')
        .replace(/Alt|Option/g, '⌥')
        .split('+')
        .filter(Boolean);
    // HIG order: ⌃⌥⇧⌘, then the key, with no separators.
    const mods = MAC_ORDER.filter((m) => parts.includes(m));
    const rest = parts.filter((p) => !MAC_ORDER.includes(p)).map((p) => (p.length === 1 ? p.toUpperCase() : p));
    return mods.join('') + rest.join('+');
}

/** Back to an Electron accelerator; takes both "⇧⌘X" and the older "⌘+⇧+X". */
export function toElectronFormat(label: string): string {
    return label
        .replace(/([⌃⌥⇧⌘])(?!\+)/g, '$1+')
        .replace(/⌘/g, 'CommandOrControl')
        .replace(/⌃/g, 'Control')
        .replace(/⇧/g, 'Shift')
        .replace(/⌥/g, 'Alt');
}
