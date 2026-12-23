import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { isolateLensHost, keepAttributes } from './dom-isolation.ts';

type Listener = (event: FakeEvent) => void;

class FakeEvent {
    readonly type: string;
    stopped = false;
    immediateStopped = false;
    private path: unknown[];

    constructor(type: string, path: unknown[] = []) {
        this.type = type;
        this.path = path;
    }

    stopPropagation(): void {
        this.stopped = true;
    }

    stopImmediatePropagation(): void {
        this.immediateStopped = true;
    }

    composedPath(): unknown[] {
        return this.path;
    }
}

function makeTarget() {
    const listeners = new Map<string, { fn: Listener; capture: boolean }[]>();
    return {
        dataset: {} as Record<string, string>,
        addEventListener(type: string, fn: Listener, capture = false) {
            const list = listeners.get(type) ?? [];
            list.push({ fn, capture });
            listeners.set(type, list);
        },
        dispatch(event: FakeEvent, captureOnly = false) {
            for (const entry of listeners.get(event.type) ?? []) {
                if (captureOnly && !entry.capture) continue;
                entry.fn(event);
                if (event.immediateStopped) break;
            }
        }
    };
}

test('isolateLensHost stops host UI events from bubbling out and ignores repeat setup', () => {
    const host = makeTarget();
    const fakeWindow = makeTarget();
    (globalThis as unknown as { window?: unknown }).window = fakeWindow;

    try {
        isolateLensHost(host as unknown as HTMLElement);
        isolateLensHost(host as unknown as HTMLElement);

        assert.equal(host.dataset.lensIsolated, '1');

        for (const type of ['click', 'keydown', 'input', 'change', 'submit', 'wheel', 'paste']) {
            const event = new FakeEvent(type, [host]);
            host.dispatch(event);
            assert.equal(event.stopped, true, `expected ${type} to stopPropagation`);
        }

        const outsideAfterDrag = new FakeEvent('click', []);
        host.dispatch(new FakeEvent('mousedown', [host]));
        fakeWindow.dispatch(outsideAfterDrag, true);
        assert.equal(outsideAfterDrag.immediateStopped, true);

        const normalOutsideClick = new FakeEvent('click', []);
        fakeWindow.dispatch(normalOutsideClick, true);
        assert.equal(normalOutsideClick.immediateStopped, false);

        const clickAfterRightClick = new FakeEvent('click', []);
        host.dispatch(new FakeEvent('mousedown', [host]));
        fakeWindow.dispatch(new FakeEvent('mousedown', []), true);
        fakeWindow.dispatch(clickAfterRightClick, true);
        assert.equal(clickAfterRightClick.immediateStopped, false);
    } finally {
        delete (globalThis as unknown as { window?: unknown }).window;
    }
});

test('keepAttributes puts back what was there and removes what was not', () => {
    const attributes = new Map([['style', '--font-sans: Host']]);
    const element = {
        getAttribute: (name: string) => attributes.get(name) ?? null,
        setAttribute: (name: string, value: string) => attributes.set(name, value),
        removeAttribute: (name: string) => attributes.delete(name)
    };

    const result = keepAttributes(element as unknown as Element, ['style', 'data-theme'], () => {
        element.setAttribute('style', '--font-sans: Lens');
        element.setAttribute('data-theme', 'dark');
        return 'store';
    });

    assert.equal(result, 'store');
    assert.deepEqual([...attributes], [['style', '--font-sans: Host']]);
});

test('LiveBlock polls get-tracker-data only while Lens drawer is open and page is visible', () => {
    const source = readFileSync(new URL('./components/LiveBlock.vue', import.meta.url), 'utf8');
    assert.match(source, /inject<Ref<boolean>>\('lensDrawerOpen'/);
    assert.match(source, /document\.hidden/);
    assert.match(source, /visibilitychange/);
});
