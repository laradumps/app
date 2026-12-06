export const SPECIAL_ENVIRONMENTS = ['dump', 'in_testing', 'original_dump', 'raise_app'] as const;

// laradumps.yaml section of each: `raise_app` is a UI setting, `in_testing` an app setting, the rest are app observers.
const SPECIAL_SECTION: Record<string, string> = { raise_app: 'ui', in_testing: 'app' };

export const isSpecialEnvironment = (value: string): boolean =>
    (SPECIAL_ENVIRONMENTS as readonly string[]).includes(value);

const formatLabel = (value: string): string => value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const SPECIAL_ENVIRONMENTS_LIST = SPECIAL_ENVIRONMENTS.map((value) => ({
    value,
    label: formatLabel(value),
    section: SPECIAL_SECTION[value] ?? 'app.observers'
}));
