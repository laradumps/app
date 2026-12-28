import { app, nativeImage, type NativeImage } from 'electron';
import { execFile } from 'child_process';
import { createHash } from 'crypto';
import path from 'path';
import { findProjectFavicon, projectFallbackKind } from './project-icon-resolve';

const SIZE = 16;
const URL_SIZE = 40;
const cache = new Map<string, { key: string; image: Promise<NativeImage | null> }>();

const LARAVEL_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAABmJLR0QA/wD/AP+gvaeTAAAE7klEQVRYhbWXaWicVRSGn/NNEu0iCHVDq3MnRls7c79EI7Uu1SIKItYF3KDSImIVUSqoVKW4gtWi2KpI3VC01Gr7R4v+qCAF0bp0sTMTU7TpfBPXuiFYrZ1O7uuPmDSxM5MQ4/v73PM+99xzv+9co4aUzbQTaRnwLYF7rSv5oVbceCgaZnxq25HybiWR3gVbh+w7IvLybrHa2g753wDU2dksn1lItbodYx8t0QwrlF6wYmkJ1nQapiwTql8qzswfbwBTrvV0LKwCdhBSd1pXz85agfLuPOBJsF8R86xY2j1ScnWefASVyg0Q1lqhd1etmIgoXAJkwJpIhVQD1BTQBJpNSh2NjTubFbtFVCpFIIZok7xbqmnTDjsYAMBYCryN9L68e06dJx8xmCx34vGK068SbCXYw2DvNTT3rRdQ+Xkr0iWEcL4Vknns3z8DYyItf30hn1moqxjcaD+ArGqF0vOEqgdVqFTyyrmb5d2jWN9mAtvRpJwVSmvrGseZafLuHQgrUHSHFcoXWlfvFwC249tfLJ8sIuJS0Dx2pD9WLn0W/SUdUuWub34FblP7CSsJ0etAD5byVuj5sdGu+wnCKrA2jIusUPqkVohtL2+TP+F6iDZgbAAmR7UDe7uATcDblh+Fef+qFLJnkdbJu5eUdccM48tmJyt2j0C0CXgR+o+hJsCYZbYG+2s6su+J2C7vFuvMqRMUuwVEe7oJOhJZzJTk8YElTY3yjYkhv/sPYIk63Iv0sYw9TT8BWzAus0J5K4DmHPAdd4BBkM+TBLha3v1AqF7xT38dpPE9gjFoXAD+udeHYmHSqBb83joY958BlHNz2OG2AHsQbynO3KVstqVmLJjizHwqfUXEy/8JQHE6o1xmHaYXgPutkMzENIvAGUR7uuTdZcPj3Sxy7mNCuBF0uRWTW2CsTRhYBNaJ6Qn2Ns+znTv3AVi+XAKuVM7NIeJJ+fStwESippeAU4HFFMtvGmgg1agr0F8+twA0E7PvkMVWSJYNmA+VFZON9E2aDRwOHAYqMKl6ihWTN4aaj7oC8ukzkS1H7MN0keWTrY1Aid218MdSxAfASYS+5bbpm7214kcAsKnymVWgs8EWUyit/fcOhpm3Z2YStBwBkV1t+eRTeddwnBsBQA8ADzK5emO9HQAobpsK+x9BOhfjHvLJmkagQ1W/Byz1NPAhaC5/tnTWNO48dqK8uw9Vt6DoK5orMyyfvD5ac2hQAcv3FIFzFWfmEsIritPdhHC7Fb/uERg+cyUVPQZspmozrbtUHq1pLQCrD1Jar7a2DUyoLsJSH8m71cAsUCBE11jXrs9G8Gh80+TTF8u73fLphxQf3fBTqvjEo+RdXt7drQbQAMq6Dnm3Ud59NPTvdxCdFcrvUlUH2NFoQrd8ZqHqUPcPJ9ZLxLZ656zpx01R7FYQaT3YaqYns20j1boAANZd/t4KyU2YLgddh09/MjCzjVaDk3BzczcAe5uzVig9b2vpa7Ru+EyYL29loPHQKnm3mRDdaV27ehua+9YLqPyyAtMu0CzL134D1FKdUpfW01LJAVuIwqeK3QNy7tCDjA9Mwk9h3GH58tx6D5B6athIAGqfehxKLUU2B7MlSNdgvIboABZgPMq05JmRSj1mgAMgrecQtBxCO9h+4DlSPGifJ7+NxXhMEkSK3bXybvp45fwbVGIhfMcZ1zIAAAAASUVORK5CYII=';

const COMPOSER_PNG =
    'data:image/png;base64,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';

const DEFAULT_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAIKADAAQAAAABAAAAIAAAAACPTkDJAAAB4klEQVRYCe1WTUsCURS9782MFprRF4HLhAiCFq1bBoFhuDKK9vUPWgShQRTt+hNR0iKygsBW7lsIgUhroYVGaYgfM9O9DG8YZ9QyB9rMA3lf55573rnjmwHwmufAPzvArPmvMtm4BHCm6xBhjHHrnm2sI+by5Tm3k0wmNdveQFNZoC8yjwscWBrnCuuQJRAdPeqDrcXllU9c3evYGXBiClA0aR3PrGiq+lCrvB1jhp4n8wVCS/7RwDlidtO32VJiY/VowLwm3BQAoI8BMNBBK/VLTpHNr8+8xKVD2T9ywhlLXWeeUiZjjwHWTEPXXlWA/c3Y6o2A9auzwHTt69X3XLvVOEXhza4A2yIeCnOxeSozlVtsWxwQS7/v6x+VO0TT78eGDvDg5OwBl6QolRsDChTkEIBCp3zB8fkfGf8CYNAwwqjcRnMI4MCXFNkfFAA3e+Ses/M5BGig5VvthvmQ2AOGmSs+f5yDFLFyOATgw1pu1j6KVpBbY3liugyAV52l/flfYOEYaugJ8BzwHPAcsDjAqnSjMOBhenMNdbt0CSZO4ja2jFw0Nq/iFlfvFZBP6HUZmglHu3C4sqQDtCiXIDNPuh1bK2igJ/ADo0hfLwLgVm9w6kXKQbnc4vV4PAeGduAbQ+OFNxT5YpEAAAAASUVORK5CYII=';

let blank: NativeImage | null = null;
let laravel: NativeImage | null = null;
let composer: NativeImage | null = null;
let fallbackDefault: NativeImage | null = null;

const decodeIcon = (dataUrl: string): NativeImage =>
    nativeImage.createFromDataURL(dataUrl).resize({ width: SIZE, height: SIZE, quality: 'best' });

const laravelIcon = (): NativeImage => (laravel ??= decodeIcon(LARAVEL_PNG));
const composerIcon = (): NativeImage => (composer ??= decodeIcon(COMPOSER_PNG));
const defaultIcon = (): NativeImage => (fallbackDefault ??= decodeIcon(DEFAULT_PNG));

const fallbackIcon = (projectPath: string): NativeImage => {
    const kind = projectFallbackKind(projectPath);
    if (kind === 'laravel') return laravelIcon();
    if (kind === 'composer') return composerIcon();
    return defaultIcon();
};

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

const load = async ({ file, key }: { file: string; key: string }, size = SIZE): Promise<NativeImage | null> => {
    const source = file.endsWith('.ico') && process.platform === 'darwin' ? await toPng(file, key) : file;
    const image = source ? nativeImage.createFromPath(source) : null;
    return image && !image.isEmpty() ? image.resize({ width: size, height: size, quality: 'best' }) : null;
};

export const projectIcon = async (projectPath: unknown): Promise<NativeImage | null> => {
    if (typeof projectPath !== 'string' || !projectPath) return null;
    if (!path.isAbsolute(projectPath)) return defaultIcon();

    const favicon = findProjectFavicon(projectPath);
    if (!favicon) {
        cache.delete(projectPath);
        return fallbackIcon(projectPath);
    }

    let entry = cache.get(projectPath);
    if (entry?.key !== favicon.key) {
        entry = { key: favicon.key, image: load(favicon).catch(() => null) };
        cache.set(projectPath, entry);
    }

    return (await entry.image) ?? fallbackIcon(projectPath);
};

export const projectIconUrl = async (projectPath: unknown): Promise<string | null> => {
    if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) return null;
    const favicon = findProjectFavicon(projectPath);
    const image = favicon && (await load(favicon, URL_SIZE).catch(() => null));
    return image ? image.toDataURL() : null;
};
