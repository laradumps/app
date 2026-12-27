export type TraceFrame = { file?: string; line?: number; route?: string | null };

export const forwardSlashes = (file: string): string => file.replace(/\\/g, '/');

export const isVendorFile = (file?: string): boolean => !file || /\/vendor\/|eval\(\)'d/.test(forwardSlashes(file));

export const traceLines = (frames: unknown, shorten: (file: string) => string = forwardSlashes): string[] => {
    if (!Array.isArray(frames)) return [];

    return (frames as TraceFrame[])
        .filter((frame) => !isVendorFile(frame?.file))
        .map(({ file, line, route }) => `${shorten(file!)}:${line}${route ? ` ${route}` : ''}`);
};
