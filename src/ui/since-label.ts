export const sinceLabel = (at: number, now: number, locale: string): string => {
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const seconds = Math.max(0, (now - at) / 1000);
    if (seconds < 45) return format.format(0, 'second');
    const minutes = Math.max(1, Math.round(seconds / 60));
    if (minutes < 60) return format.format(-minutes, 'minute');
    const hours = Math.round(seconds / 3600);
    if (hours < 24) return format.format(-hours, 'hour');
    return format.format(-Math.round(seconds / 86400), 'day');
};
