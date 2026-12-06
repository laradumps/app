type ScreenItem = { to_screen?: { screen_name?: string } };

export function oldestOverCap(items: readonly ScreenItem[], screen: string | undefined, limit: number): number {
    let count = 0;
    let oldest = -1;
    for (let i = 0; i < items.length; i++) {
        if (items[i].to_screen?.screen_name !== screen) continue;
        if (oldest === -1) oldest = i;
        count++;
    }
    return count >= limit ? oldest : -1;
}
