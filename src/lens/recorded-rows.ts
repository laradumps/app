import type { LiveColumn } from './live';
import type { RequestRecord } from './request-tree';

export type GateRow = {
    id: string;
    ability: string;
    result: 'allowed' | 'denied';
    target: string;
    source: string;
};

export type CacheRow = {
    id: string;
    op: string;
    key: string;
    store: string;
    value?: unknown;
    expiration?: number | null;
    source: string;
};

export type ArtisanRow = {
    id: string;
    kind: 'command' | 'schedule';
    command: string;
    exitCode: number | null;
    detail: string;
    arguments?: unknown;
    options?: unknown;
    output?: string;
    source: string;
};

export type DynamicBlock =
    | { kind: 'kv'; title: string | null; items: { key: string; value: unknown }[] }
    | {
          kind: 'table';
          title: string | null;
          columns: string[];
          rows: {
              cells: (string | number | boolean | null)[];
              badge: string | null;
              duration: number | null;
              detail: unknown;
          }[];
      }
    | {
          kind: 'timeline';
          title: string | null;
          entries: {
              label: string;
              tag: string | null;
              badge: string | null;
              ms: number | null;
              at: number | null;
              detail: unknown;
          }[];
      }
    | { kind: 'tree'; title: string | null; value: unknown }
    | {
          kind: 'live';
          title: string | null;
          event: string;
          path: string | null;
          columns: LiveColumn[];
          request: string | null;
      };

export type DynamicScreen = {
    id: string;
    label: string;
    icon: string | null;
    group?: string | null;
    count: number;
    blocks: DynamicBlock[];
};

type Recorded = Pick<RequestRecord, 'payloads'> | null;

const payloadsOf = (record: Recorded, ...types: string[]): any[] =>
    (record?.payloads ?? []).filter((payload) => types.includes(payload?.type));

const sourceOf = (payload: any) =>
    payload.src?.file ? `${String(payload.src.file).split(/[\\/]/).pop()}:${payload.src.line ?? ''}` : '';

export const gateRows = (record: Recorded): GateRow[] =>
    payloadsOf(record, 'gate').map((payload, index) => {
        const body = payload.body ?? payload.gate ?? {};
        return {
            id: String(payload.id ?? index),
            ability: String(body.ability ?? ''),
            result: body.result === 'allowed' ? 'allowed' : 'denied',
            target: String(body.target ?? ''),
            source: sourceOf(payload)
        };
    });

export const cacheRows = (record: Recorded): CacheRow[] =>
    payloadsOf(record, 'cache').map((payload, index) => {
        const body = payload.body ?? {};
        return {
            id: String(payload.id ?? index),
            op: String(body.op ?? ''),
            key: String(body.key ?? ''),
            store: String(body.store ?? ''),
            value: body.value,
            expiration: body.expiration ?? null,
            source: sourceOf(payload)
        };
    });

export const artisanRows = (record: Recorded): ArtisanRow[] =>
    payloadsOf(record, 'command', 'schedule').map((payload, index) => {
        const body = payload.body ?? {};
        const schedule = payload.type === 'schedule';
        return {
            id: String(payload.id ?? index),
            kind: schedule ? 'schedule' : 'command',
            command: String(body.command ?? ''),
            exitCode: typeof body.exit_code === 'number' ? body.exit_code : null,
            detail: schedule ? [body.expression, body.description].filter(Boolean).join(' · ') : '',
            arguments: schedule ? undefined : body.arguments,
            options: schedule ? undefined : body.options,
            output: schedule ? String(body.output ?? '') : '',
            source: sourceOf(payload)
        };
    });

export const screensOf = (record: Recorded): DynamicScreen[] =>
    payloadsOf(record, 'lens_screen')
        .map((payload) => payload.body as DynamicScreen)
        .filter((screen) => screen?.id);
