const PRESETS: Record<string, string> = {
    layers: '<path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />',
    map: '<path d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3z" /><path d="M9 3v15M15 6v15" />',
    'credit-card': '<rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" />',
    clock: '<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" />',
    table: '<rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" />'
};

export const screenIcon = (name: unknown): string =>
    typeof name === 'string' && Object.hasOwn(PRESETS, name) ? PRESETS[name] : PRESETS.table;
