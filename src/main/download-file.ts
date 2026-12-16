import fs from 'node:fs';
import path from 'node:path';

export interface FileDownloadProgress {
    percent: number;
    transferredBytes: number;
    totalBytes: number;
}

const RETRY_MS = 1000;

export const downloadFile = (
    session: Electron.Session,
    url: string,
    file: string,
    onProgress: (progress: FileDownloadProgress) => void
): Promise<void> =>
    new Promise((resolve, reject) => {
        const { href } = new URL(url);
        fs.mkdirSync(path.dirname(file), { recursive: true });

        const onDownload = (_event: Electron.Event, item: Electron.DownloadItem): void => {
            if (item.getURLChain()[0] !== href) return;
            session.removeListener('will-download', onDownload);

            let retry: ReturnType<typeof setTimeout> | undefined;
            item.setSavePath(file);

            item.on('updated', (_event, state) => {
                const transferredBytes = item.getReceivedBytes();
                const totalBytes = item.getTotalBytes();
                onProgress({
                    percent: totalBytes ? (transferredBytes / totalBytes) * 100 : 0,
                    transferredBytes,
                    totalBytes
                });

                if (state !== 'interrupted' || !item.canResume()) return;
                clearTimeout(retry);
                retry = setTimeout(() => item.canResume() && item.resume(), RETRY_MS);
            });

            item.once('done', (_event, state) => {
                clearTimeout(retry);
                if (state === 'completed') resolve();
                else if (state === 'cancelled') reject(new Error('The download was cancelled'));
                else reject(new Error(`The download of ${path.basename(file)} was interrupted`));
            });
        };

        session.on('will-download', onDownload);
        session.downloadURL(href);
    });
