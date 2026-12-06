const lc = (value: unknown): string => String(value ?? '').toLowerCase();
const firstOf = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);

export const matchesMailSearch = (item: any, term: string): boolean =>
    lc(item?.subject ?? item?.mail?.subject).includes(term) ||
    lc(item?.from ?? item?.mail?.from).includes(term) ||
    lc(item?.to ?? item?.mail?.to).includes(term);

export const matchesLogSearch = (item: any, term: string): boolean =>
    lc(item?.message).includes(term) || lc(item?.level).includes(term) || lc(firstOf(item?.context)).includes(term);

export const matchesProfilerSearch = (item: any, term: string): boolean => lc(item?.label).includes(term);

export const matchesDumpSearch = (item: any, term: string): boolean => {
    if (lc(item?.with_label?.label).includes(term)) {
        return true;
    }

    const content = item?.[item?.type];

    if (typeof content === 'string') {
        return content.toLowerCase().includes(term);
    }

    if (content && typeof content === 'object') {
        return lc(content.value ?? content.dump ?? content.label).includes(term);
    }

    return false;
};

export const matchesScreenSearch = (screenName: string, item: any, term: string): boolean => {
    if (!term) {
        return true;
    }

    switch (screenName) {
        case 'logs':
            return matchesLogSearch(item, term);
        case 'profiler':
            return matchesProfilerSearch(item, term);
        default:
            return matchesDumpSearch(item, term);
    }
};
