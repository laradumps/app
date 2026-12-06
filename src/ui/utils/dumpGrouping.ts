import type { Payload } from '@ui/types/Payload';
import dayjs, { type Dayjs } from 'dayjs';

const FORMAT = { second: 'YYYY-MM-DD HH:mm:ss', minute: 'YYYY-MM-DD HH:mm' } as const;

export function groupByTime(payloads: Payload[], unit: keyof typeof FORMAT = 'second'): Record<string, Payload[]> {
    const cache = unit === 'second' ? '_formatted_date_time' : '_formatted_minute';
    return payloads.reduce(
        (groups, payload) => {
            if (!(payload as any)[cache]) {
                (payload as any)[cache] = dayjs(payload.date_time).format(FORMAT[unit]);
            }
            const groupKey = (payload as any)[cache];
            if (!groups[groupKey]) {
                groups[groupKey] = [];
            }
            groups[groupKey].push(payload);
            return groups;
        },
        {} as Record<string, Payload[]>
    );
}

export const regionClock = (at: Dayjs): string =>
    at.toDate().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function groupLabel(
    key: string,
    now: Dayjs = dayjs(),
    clock: (at: Dayjs) => string | undefined = () => undefined
): string {
    const at = dayjs(key);
    const time = clock(at) ?? at.format('HH:mm');
    if (at.isSame(now, 'day')) return `Today ${time}`;
    if (at.isSame(now.subtract(1, 'day'), 'day')) return `Yesterday ${time}`;
    if (now.startOf('day').diff(at.startOf('day'), 'day') < 7) return `${at.format('ddd')} ${time}`;
    return `${at.format(at.isSame(now, 'year') ? 'MMM D' : 'MMM D, YYYY')} ${time}`;
}

export function groupFile(payloads: Payload[]): string | null {
    const files = new Set(payloads.map((payload) => payload.ide_handle?.real_path ?? ''));
    if (files.size !== 1) return null;
    const name = payloads[0].ide_handle?.class_name;
    return payloads[0].ide_handle?.real_path && name && name !== 'empty' ? name : null;
}
