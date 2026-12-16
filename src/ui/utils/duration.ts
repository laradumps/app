const UNITS: [string, number][] = [
    ['year', 31_557_600_000],
    ['month', 2_629_800_000],
    ['week', 604_800_000],
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
    ['second', 1000]
];

export const formatDuration = (ms: number): string => {
    let rest = Math.abs(ms);

    const parts = UNITS.flatMap(([unit, size]) => {
        const count = unit === 'second' ? rest / size : Math.floor(rest / size);
        rest -= count * size;
        return count ? `${count} ${unit}${count === 1 ? '' : 's'}` : [];
    });

    return parts.join(', ') || '0 seconds';
};
