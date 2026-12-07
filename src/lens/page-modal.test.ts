import assert from 'node:assert/strict';
import test from 'node:test';
import { coveringLayer, watchPageModal, type ModalProbe } from './page-modal.ts';

type Node = { name: string; parentElement: Node | null; width: number; height: number; fixed: boolean };

const node = (name: string, parent: Node | null, width: number, height: number, fixed = false): Node => ({
    name,
    parentElement: parent,
    width,
    height,
    fixed
});

const probe = (hit: Node | null): ModalProbe => ({
    hit: () => hit as unknown as Element,
    box: (el) => el as unknown as Node,
    fixed: (el) => (el as unknown as Node).fixed,
    viewport: () => ({ width: 1000, height: 800 })
});

const html = node('html', null, 1000, 3000);
const body = node('body', html, 1000, 3000);

test('finds the fixed full-screen overlay above the hit element', () => {
    const overlay = node('overlay', body, 1000, 800, true);
    const panel = node('panel', overlay, 400, 900);
    const button = node('button', panel, 80, 30);

    assert.equal((coveringLayer(probe(button)) as unknown as Node)?.name, 'overlay');
});

test('ignores plain page content, tall wrappers and small fixed boxes', () => {
    const main = node('main', body, 1000, 3000);
    const card = node('card', main, 300, 200);
    const toast = node('toast', body, 300, 60, true);

    assert.equal(coveringLayer(probe(card)), null);
    assert.equal(coveringLayer(probe(toast)), null);
    assert.equal(coveringLayer(probe(null)), null);
});

test('never treats body or html as the overlay', () => {
    const fixedBody = node('body', html, 1000, 800, true);

    assert.equal(coveringLayer(probe(fixedBody)), null);
});

test('waits for the body before watching, as when the drawer reopens from the page head', () => {
    const listeners: Record<string, () => void> = {};
    const observed: unknown[] = [];
    const doc = {
        body: null as object | null,
        addEventListener: (type: string, fn: () => void) => (listeners[type] = fn),
        removeEventListener: () => {},
        elementsFromPoint: () => []
    };
    const g = globalThis as Record<string, unknown>;
    const saved = { document: g.document, window: g.window, MutationObserver: g.MutationObserver };
    Object.assign(g, {
        document: doc,
        window: { innerWidth: 1000, innerHeight: 800 },
        MutationObserver: class {
            observe(target: unknown) {
                observed.push(target);
            }
            disconnect() {}
        }
    });

    try {
        const watch = watchPageModal(
            null,
            () => false,
            () => {}
        );
        assert.equal(observed.length, 0);

        doc.body = {};
        listeners.DOMContentLoaded();
        assert.deepEqual(observed, [doc.body]);
        watch.stop();
    } finally {
        Object.assign(g, saved);
    }
});
