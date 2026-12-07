import assert from 'node:assert/strict';
import test from 'node:test';
import { coveringLayer, type ModalProbe } from './page-modal.ts';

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
