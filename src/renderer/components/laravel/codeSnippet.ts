import type { CodeSnippet } from '../../../ui/types/Payload.ts';

export type TraceRow =
    | { kind: 'frame'; index: number; frame: CodeSnippet }
    | { kind: 'vendor-group'; group: number; count: number; open: boolean };

export interface SnippetLine {
    lineNumber: string;
    content: string;
}

const KNOWN_ROOTS =
    /^.*?\/((?:app|src|vendor|routes|database|config|tests|bootstrap|resources|public|packages|modules)\/)/;

export const isVendorFrame = (frame: CodeSnippet): boolean => !frame.file || /\/vendor\/|eval\(\)'d/.test(frame.file);

export const relativeFramePath = (file: string, projectRoot?: string | null): string => {
    const root = projectRoot?.replace(/\/+$/, '');
    if (root && file.startsWith(root + '/')) {
        return file.slice(root.length + 1);
    }

    return file.replace(KNOWN_ROOTS, '$1');
};

export const splitFramePath = (file: string, projectRoot?: string | null): { dir: string; base: string } => {
    const rel = relativeFramePath(file, projectRoot);
    const slash = rel.lastIndexOf('/');

    return {
        dir: slash === -1 ? '' : rel.slice(0, slash + 1),
        base: slash === -1 ? rel : rel.slice(slash + 1)
    };
};

export const frameSnippetEntries = (frame: CodeSnippet): SnippetLine[] => {
    if (!frame.snippet || Array.isArray(frame.snippet)) {
        return [];
    }

    const entries = Object.entries(frame.snippet);
    if (entries.length === 0) {
        return [];
    }

    if (entries.length === 1 && String(frame.route ?? '').startsWith('#')) {
        return [];
    }

    return entries
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([lineNumber, content]) => ({
            lineNumber,
            content: String(content ?? '')
        }));
};

export const hasExpandableSnippet = (frame: CodeSnippet): boolean =>
    Boolean(frame.file) && frameSnippetEntries(frame).length > 0;

export const frameMethodLabel = (frame: CodeSnippet): string => {
    const route = frame.route ?? '';
    if (route && !route.includes('/') && !route.startsWith('#')) {
        return route;
    }

    if (route.startsWith('#') && frame.snippet && !Array.isArray(frame.snippet)) {
        const values = Object.values(frame.snippet);
        if (values.length === 1) {
            return String(values[0] ?? '');
        }
    }

    return '';
};

export const defaultActiveFrameIndex = (frames: CodeSnippet[]): number => {
    const appWithSnippet = frames.findIndex((frame) => !isVendorFrame(frame) && hasExpandableSnippet(frame));
    if (appWithSnippet !== -1) {
        return appWithSnippet;
    }

    return frames.findIndex((frame) => hasExpandableSnippet(frame));
};

export const groupTraceFrames = (frames: CodeSnippet[], openGroups: Set<number>): TraceRow[] => {
    const rows: TraceRow[] = [];
    let run: { kind: 'frame'; index: number; frame: CodeSnippet }[] = [];

    const flush = () => {
        if (run.length > 1) {
            const group = run[0].index;
            const open = openGroups.has(group);
            rows.push({ kind: 'vendor-group', group, count: run.length, open });
            if (open) {
                rows.push(...run);
            }
        } else {
            rows.push(...run);
        }
        run = [];
    };

    frames.forEach((frame, index) => {
        if (index > 0 && isVendorFrame(frame)) {
            run.push({ kind: 'frame', index, frame });
            return;
        }
        flush();
        rows.push({ kind: 'frame', index, frame });
    });
    flush();

    return rows;
};
