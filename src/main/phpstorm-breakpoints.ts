import type { Breakpoint } from '../shared/types/xdebug';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (text: string): string =>
    text.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/gi, (_match, decimal, hex, name) =>
        name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16))
    );

const inside = (xml: string, open: string, close: string): string => {
    const start = xml.indexOf(open);
    const end = start === -1 ? -1 : xml.indexOf(close, start);
    return end === -1 ? '' : xml.slice(start + open.length, end);
};

export const parseBreakpoints = (workspaceXml: string, projectPath: string): Breakpoint[] => {
    const manager = inside(workspaceXml, '<component name="XDebuggerManager">', '</component>');
    const breakpoints = inside(manager, '<breakpoints>', '</breakpoints>');
    const root = projectPath.replace(/\/$/, '');

    return [...breakpoints.matchAll(/<line-breakpoint\b([^>]*)>([\s\S]*?)<\/line-breakpoint>/g)].flatMap(
        ([, attributes, body]) => {
            const url = body.match(/<url>([^<]*)<\/url>/)?.[1];
            const line = body.match(/<line>(\d+)<\/line>/)?.[1];
            if (!url || !line || !/\benabled="true"/.test(attributes)) return [];
            return [{ url: decode(url).replace('$PROJECT_DIR$', () => root), line: Number(line) + 1, enabled: true }];
        }
    );
};
