export const SIZE = 16;
const WHITE = [255, 255, 255, 255];
const RED = [28, 43, 196, 255];

export const paintIcon = (paint: (x: number, y: number) => number[] | null): Buffer => {
    const buffer = Buffer.alloc(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const color = paint(x + 0.5, y + 0.5);
            if (color) buffer.set(color, (y * SIZE + x) * 4);
        }
    }
    return buffer;
};

export const ICONS = {
    pause: (x: number, y: number) => (y > 3 && y < 13 && ((x > 4 && x < 7) || (x > 9 && x < 12)) ? WHITE : null),
    play: (x: number, y: number) => (x > 5 && x < 13 && Math.abs(y - 8) < ((13 - x) * 5) / 7 ? WHITE : null),
    clear: (x: number, y: number) =>
        x > 3 && x < 13 && y > 3 && y < 13 && (Math.abs(x - y) < 1.2 || Math.abs(x + y - 16) < 1.2) ? WHITE : null,
    dot: (x: number, y: number) => (Math.hypot(x - 8, y - 8) < 6.5 ? RED : null)
};
