export const KNOWN_SCREENS = ['logs', 'profiler', 'jobs', 'mail', 'queries', 'brain', 'http'] as const;

export const isKnownScreen = (value: string): boolean => (KNOWN_SCREENS as readonly string[]).includes(value);
