const BASE_HERO_HEIGHT = 168;
const MIN_TOP_OFFSET = 24;
const RESERVED_BOTTOM = 216;

export const emptyHeroTopOffset = (stageHeight: number, headerHeight: number): number => {
    const targetFromStage = Math.round((stageHeight - BASE_HERO_HEIGHT) / 2);
    const maxOffset = Math.max(MIN_TOP_OFFSET, stageHeight - headerHeight - RESERVED_BOTTOM);
    return Math.max(MIN_TOP_OFFSET, Math.min(targetFromStage - headerHeight, maxOffset));
};
