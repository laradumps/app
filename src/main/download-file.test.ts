import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { downloadFile, type FileDownloadProgress } from './download-file.ts';

const URL_DMG = 'https://github.com/laradumps/app/releases/download/v5.0.0/LaraDumps-5.0.0-arm64.dmg';

class Item extends EventEmitter {
    savePath = '';
    resumed = 0;
    received = 0;
    url: string;
    constructor(url: string) {
        super();
        this.url = url;
    }
    getURLChain = () => [this.url, 'https://objects.githubusercontent.com/asset'];
    setSavePath = (file: string) => (this.savePath = file);
    getReceivedBytes = () => this.received;
    getTotalBytes = () => 200;
    canResume = () => true;
    resume = () => (this.resumed += 1);
}

const start = () => {
    const session = Object.assign(new EventEmitter(), { requested: '', downloadURL: (url: string) => void url });
    session.downloadURL = (url) => void (session.requested = url);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'download-file-')), 'update', 'LaraDumps.dmg');
    const progress: FileDownloadProgress[] = [];
    const done = downloadFile(session as unknown as Electron.Session, URL_DMG, file, (value) => progress.push(value));
    const item = new Item(URL_DMG);
    return { session, file, progress, done, item };
};

test('saves to the given file, reports progress and resolves when complete', async () => {
    const { session, file, progress, done, item } = start();
    assert.equal(session.requested, URL_DMG);
    assert.equal(fs.existsSync(path.dirname(file)), true);

    session.emit('will-download', {}, item);
    assert.equal(item.savePath, file);
    item.received = 50;
    item.emit('updated', {}, 'progressing');
    item.emit('done', {}, 'completed');

    await done;
    assert.deepEqual(progress, [{ percent: 25, transferredBytes: 50, totalBytes: 200 }]);
    assert.equal(session.listenerCount('will-download'), 0);
});

test('leaves other downloads of the session alone', async () => {
    const { session, done, item } = start();
    const other = new Item('https://example.test/theme.zip');
    session.emit('will-download', {}, other);
    assert.equal(other.savePath, '');
    assert.equal(session.listenerCount('will-download'), 1);

    session.emit('will-download', {}, item);
    item.emit('done', {}, 'completed');
    await done;
});

test('rejects when the download fails or is cancelled', async () => {
    for (const [state, message] of [
        ['interrupted', 'The download of LaraDumps.dmg was interrupted'],
        ['cancelled', 'The download was cancelled']
    ]) {
        const { session, done, item } = start();
        session.emit('will-download', {}, item);
        item.emit('done', {}, state);
        await assert.rejects(done, { message });
    }
});

test('resumes an interrupted download after a pause', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { session, done, item } = start();
    session.emit('will-download', {}, item);
    item.emit('updated', {}, 'interrupted');
    assert.equal(item.resumed, 0);
    t.mock.timers.tick(1000);
    assert.equal(item.resumed, 1);
    item.emit('done', {}, 'completed');
    await done;
});
