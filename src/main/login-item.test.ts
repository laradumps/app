import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autostartEntry, loginItemCommand } from './login-item.ts';

test('macOS adds and removes the app bundle by the name earlier versions used', () => {
    const exec = '/Applications/My "Tools"/LaraDumps.app/Contents/MacOS/LaraDumps';
    const [command, add] = loginItemCommand('darwin', true, exec);
    assert.equal(command, '/usr/bin/osascript');
    assert.match(add[3], /^tell application "System Events" to make login item/);
    assert.deepEqual(add.slice(-2), ['/Applications/My "Tools"/LaraDumps.app', 'LaraDumps']);

    const [, remove] = loginItemCommand('darwin', false, exec);
    assert.match(remove[3], /delete login item/);
    assert.equal(remove.at(-1), 'LaraDumps');
});

test('Windows writes the same Run value earlier versions used', () => {
    const exec = 'C:\\Users\\Ana Lima\\AppData\\Local\\Programs\\laradumps\\LaraDumps.exe';
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    const [command, add] = loginItemCommand('win32', true, exec);
    assert.match(command, /\\System32\\reg\.exe$/);
    assert.deepEqual(add, ['ADD', key, '/v', 'LaraDumps', '/t', 'REG_SZ', '/d', `"${exec}"`, '/f']);
    assert.deepEqual(loginItemCommand('win32', false, exec)[1], ['DELETE', key, '/v', 'LaraDumps', '/f']);
});

test('Linux quotes the path of the program', () => {
    assert.match(
        autostartEntry('laradumps', '/home/ana/My Apps/LaraDumps.AppImage'),
        /^Exec="\/home\/ana\/My Apps\/LaraDumps\.AppImage"$/m
    );
});
