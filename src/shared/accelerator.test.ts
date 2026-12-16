import assert from 'node:assert/strict';
import test from 'node:test';
import { beautifyShortcut, toElectronFormat } from '../renderer/utils/shortcut.ts';
import { acceleratorFromEvent, acceleratorMatcher, type KeyInput } from './accelerator.ts';

const press = (key: string, code: string, ...modifiers: string[]): KeyInput => ({
    key,
    code,
    control: modifiers.includes('control'),
    alt: modifiers.includes('alt'),
    shift: modifiers.includes('shift'),
    meta: modifiers.includes('meta')
});

const matches = (accelerator: string, isMac: boolean, input: KeyInput) => acceleratorMatcher(accelerator, isMac)(input);

test('CommandOrControl is Command on macOS and Control elsewhere', () => {
    assert.equal(matches('CommandOrControl+K', true, press('k', 'KeyK', 'meta')), true);
    assert.equal(matches('CommandOrControl+K', true, press('k', 'KeyK', 'control')), false);
    assert.equal(matches('CommandOrControl+K', false, press('k', 'KeyK', 'control')), true);
    assert.equal(matches('CommandOrControl+K', false, press('k', 'KeyK', 'meta')), false);
    assert.equal(matches('Command+K', false, press('k', 'KeyK', 'meta')), false);
});

test('the modifiers have to be exactly the ones asked for', () => {
    assert.equal(matches('CommandOrControl+Shift+X', true, press('x', 'KeyX', 'meta', 'shift')), true);
    assert.equal(matches('CommandOrControl+Shift+X', true, press('x', 'KeyX', 'meta')), false);
    assert.equal(matches('CommandOrControl+K', true, press('k', 'KeyK', 'meta', 'shift')), false);
});

test('a modifier that changes the character does not stop the match', () => {
    assert.equal(matches('Alt+Shift+T', true, press('ˇ', 'KeyT', 'alt', 'shift')), true);
    assert.equal(matches('Ctrl+Shift+1', false, press('!', 'Digit1', 'control', 'shift')), true);
    assert.equal(matches('Ctrl+/', false, press('/', 'Slash', 'control')), true);
    assert.equal(matches('Ctrl+\\', false, press('/', 'Slash', 'control')), false);
});

test('named keys and the function keys', () => {
    for (let number = 1; number <= 12; number++) {
        assert.equal(matches(`F${number}`, true, press(`F${number}`, `F${number}`)), true);
    }
    assert.equal(matches('F1', true, press('F11', 'F11')), false);
    assert.equal(matches('Ctrl+Enter', false, press('Enter', 'Enter', 'control')), true);
    assert.equal(matches('Ctrl+Plus', false, press('+', 'NumpadAdd', 'control')), true);
    assert.equal(matches('shift+ctrl+left', false, press('ArrowLeft', 'ArrowLeft', 'control', 'shift')), true);
});

test('a broken accelerator throws', () => {
    for (const accelerator of ['', 'CommandOrControl', 'Ctrl+', 'Ctrl+num_1', 'Ctrl+K+L', 'constructor+K']) {
        assert.throws(() => acceleratorMatcher(accelerator, true), /Invalid accelerator/, accelerator);
    }
});

test('a recorded shortcut survives the label and matches the same keys', () => {
    const cases = [
        press('ˇ', 'KeyT', 'alt', 'shift'),
        press('k', 'KeyK', 'control', 'shift'),
        press('!', 'Digit1', 'control', 'shift'),
        press('F5', 'F5'),
        press('ArrowUp', 'ArrowUp', 'control', 'alt'),
        press('l', 'KeyL', 'meta')
    ];
    for (const platform of ['darwin', 'win32']) {
        for (const input of cases) {
            const recorded = acceleratorFromEvent(
                {
                    code: input.code,
                    ctrlKey: input.control,
                    altKey: input.alt,
                    shiftKey: input.shift,
                    metaKey: input.meta
                },
                platform === 'darwin'
            );
            const saved = toElectronFormat(beautifyShortcut(String(recorded), platform));
            assert.equal(matches(saved, platform === 'darwin', input), true, `${platform} ${recorded} ${saved}`);
        }
    }
});

test('modifiers alone and Tab are not recorded', () => {
    const none = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    assert.equal(acceleratorFromEvent({ ...none, code: 'ShiftLeft', shiftKey: true }, true), null);
    assert.equal(acceleratorFromEvent({ ...none, code: 'Tab' }, true), null);
});
