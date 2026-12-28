import { traceLines } from '../../shared/trace-lines.ts';
import { searchText } from './searchText.ts';

const lc = (value: unknown): string => String(value ?? '').toLowerCase();

export const matchesMailSearch = (item: any, term: string): boolean =>
    lc(item?.subject ?? item?.mail?.subject).includes(term) ||
    lc(item?.from ?? item?.mail?.from).includes(term) ||
    lc(item?.to ?? item?.mail?.to).includes(term);

export const matchesLogSearch = (item: any, term: string): boolean =>
    lc(item?.message).includes(term) || lc(item?.level).includes(term) || searchText(item?.context).includes(term);

export const matchesProfilerSearch = (item: any, term: string): boolean => lc(item?.label).includes(term);

export const matchesDumpSearch = (item: any, term: string): boolean =>
    lc(item?.with_label?.label).includes(term) ||
    searchText(item?.[item?.type]).includes(term) ||
    lc(traceLines(item?.code_snippet).join('\n')).includes(term);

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
