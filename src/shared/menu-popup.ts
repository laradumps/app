export interface PopupBoundsItem {
    label?: string;
    checked?: boolean;
    separator?: boolean;
    accelerator?: string;
    submenu?: unknown[];
    state?: string;
}

export const estimatePopupWidth = (items: PopupBoundsItem[]): number => {
    const hasCheck = items.some((item) => item?.checked !== undefined || Boolean(item?.state));
    const hasTrailing = items.some((item) => Boolean(item?.accelerator) || Array.isArray(item?.submenu));
    const maxChars = Math.max(8, ...items.map((item) => (item?.separator ? 0 : String(item?.label ?? '').length)));
    return Math.round(maxChars * 7.6 + (hasCheck ? 24 : 14) + (hasTrailing ? 52 : 16) + 20);
};

export const clampPopupX = ({
    x,
    right,
    contentWidth,
    items
}: {
    x?: number;
    right?: number;
    contentWidth: number;
    items: PopupBoundsItem[];
}): number | undefined => {
    const hasRight = Number.isFinite(right);
    const hasX = Number.isFinite(x);
    if (!hasRight && !hasX) return undefined;

    const margin = 8;
    const width = estimatePopupWidth(items);
    const rawX = hasRight ? (right as number) - width : (x as number);
    const maxX = Math.max(margin, contentWidth - width - margin);
    return Math.round(Math.max(margin, Math.min(rawX, maxX)));
};
