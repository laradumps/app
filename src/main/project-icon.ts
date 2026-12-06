import { app, nativeImage, type NativeImage } from 'electron';
import { execFile } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

const CANDIDATES = ['favicon.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'favicon.ico'];
const SIZE = 16;
const cache = new Map<string, { key: string; image: Promise<NativeImage | null> }>();

const LARAVEL_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAABmJLR0QA/wD/AP+gvaeTAAAE7klEQVRYhbWXaWicVRSGn/NNEu0iCHVDq3MnRls7c79EI7Uu1SIKItYF3KDSImIVUSqoVKW4gtWi2KpI3VC01Gr7R4v+qCAF0bp0sTMTU7TpfBPXuiFYrZ1O7uuPmDSxM5MQ4/v73PM+99xzv+9co4aUzbQTaRnwLYF7rSv5oVbceCgaZnxq25HybiWR3gVbh+w7IvLybrHa2g753wDU2dksn1lItbodYx8t0QwrlF6wYmkJ1nQapiwTql8qzswfbwBTrvV0LKwCdhBSd1pXz85agfLuPOBJsF8R86xY2j1ScnWefASVyg0Q1lqhd1etmIgoXAJkwJpIhVQD1BTQBJpNSh2NjTubFbtFVCpFIIZok7xbqmnTDjsYAMBYCryN9L68e06dJx8xmCx34vGK068SbCXYw2DvNTT3rRdQ+Xkr0iWEcL4Vknns3z8DYyItf30hn1moqxjcaD+ArGqF0vOEqgdVqFTyyrmb5d2jWN9mAtvRpJwVSmvrGseZafLuHQgrUHSHFcoXWlfvFwC249tfLJ8sIuJS0Dx2pD9WLn0W/SUdUuWub34FblP7CSsJ0etAD5byVuj5sdGu+wnCKrA2jIusUPqkVohtL2+TP+F6iDZgbAAmR7UDe7uATcDblh+Fef+qFLJnkdbJu5eUdccM48tmJyt2j0C0CXgR+o+hJsCYZbYG+2s6su+J2C7vFuvMqRMUuwVEe7oJOhJZzJTk8YElTY3yjYkhv/sPYIk63Iv0sYw9TT8BWzAus0J5K4DmHPAdd4BBkM+TBLha3v1AqF7xT38dpPE9gjFoXAD+udeHYmHSqBb83joY958BlHNz2OG2AHsQbynO3KVstqVmLJjizHwqfUXEy/8JQHE6o1xmHaYXgPutkMzENIvAGUR7uuTdZcPj3Sxy7mNCuBF0uRWTW2CsTRhYBNaJ6Qn2Ns+znTv3AVi+XAKuVM7NIeJJ+fStwESippeAU4HFFMtvGmgg1agr0F8+twA0E7PvkMVWSJYNmA+VFZON9E2aDRwOHAYqMKl6ihWTN4aaj7oC8ukzkS1H7MN0keWTrY1Aid218MdSxAfASYS+5bbpm7214kcAsKnymVWgs8EWUyit/fcOhpm3Z2YStBwBkV1t+eRTeddwnBsBQA8ADzK5emO9HQAobpsK+x9BOhfjHvLJmkagQ1W/Byz1NPAhaC5/tnTWNO48dqK8uw9Vt6DoK5orMyyfvD5ac2hQAcv3FIFzFWfmEsIritPdhHC7Fb/uERg+cyUVPQZspmozrbtUHq1pLQCrD1Jar7a2DUyoLsJSH8m71cAsUCBE11jXrs9G8Gh80+TTF8u73fLphxQf3fBTqvjEo+RdXt7drQbQAMq6Dnm3Ud59NPTvdxCdFcrvUlUH2NFoQrd8ZqHqUPcPJ9ZLxLZ656zpx01R7FYQaT3YaqYns20j1boAANZd/t4KyU2YLgddh09/MjCzjVaDk3BzczcAe5uzVig9b2vpa7Ru+EyYL29loPHQKnm3mRDdaV27ehua+9YLqPyyAtMu0CzL134D1FKdUpfW01LJAVuIwqeK3QNy7tCDjA9Mwk9h3GH58tx6D5B6athIAGqfehxKLUU2B7MlSNdgvIboABZgPMq05JmRSj1mgAMgrecQtBxCO9h+4DlSPGifJ7+NxXhMEkSK3bXybvp45fwbVGIhfMcZ1zIAAAAASUVORK5CYII=';

let blank: NativeImage | null = null;
let laravel: NativeImage | null = null;
const laravelIcon = (): NativeImage =>
    (laravel ??= nativeImage.createFromDataURL(LARAVEL_PNG).resize({ width: SIZE, height: SIZE, quality: 'best' }));
export const blankIcon = (): NativeImage =>
    (blank ??= nativeImage.createFromBitmap(Buffer.alloc(SIZE * SIZE * 4), { width: SIZE, height: SIZE }));

const toPng = (ico: string, key: string): Promise<string | null> => {
    const out = path.join(app.getPath('temp'), `ld-favicon-${createHash('sha1').update(key).digest('hex')}.png`);
    return new Promise((resolve) =>
        execFile('sips', ['-s', 'format', 'png', ico, '--out', out], { timeout: 3000 }, (error) =>
            resolve(error ? null : out)
        )
    );
};

const findFavicon = (projectPath: string): { file: string; key: string } | null => {
    for (const name of CANDIDATES) {
        const file = path.join(projectPath, 'public', name);
        try {
            const stat = fs.statSync(file);
            if (stat.isFile() && stat.size > 0) return { file, key: `${file}:${stat.mtimeMs}:${stat.size}` };
        } catch {
            continue;
        }
    }
    return null;
};

const load = async ({ file, key }: { file: string; key: string }): Promise<NativeImage | null> => {
    const source = file.endsWith('.ico') && process.platform === 'darwin' ? await toPng(file, key) : file;
    const image = source ? nativeImage.createFromPath(source) : null;
    return image && !image.isEmpty() ? image.resize({ width: SIZE, height: SIZE, quality: 'best' }) : null;
};

export const projectIcon = (projectPath: unknown): Promise<NativeImage | null> => {
    if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) return Promise.resolve(null);

    const favicon = findFavicon(projectPath);
    if (!favicon) {
        cache.delete(projectPath);
        return Promise.resolve(fs.existsSync(path.join(projectPath, 'artisan')) ? laravelIcon() : null);
    }

    const cached = cache.get(projectPath);
    if (cached?.key === favicon.key) return cached.image;

    const image = load(favicon).catch(() => null);
    cache.set(projectPath, { key: favicon.key, image });
    return image;
};
