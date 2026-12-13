import assert from 'node:assert/strict';
import test from 'node:test';
import { clampPopupX, estimatePopupWidth } from './menu-popup.ts';

test('clampPopupX aligns right-anchored toolbar menus inside the window bounds', () => {
    const items = [
        { label: 'Environments', submenu: [] },
        { label: 'Saved Dumps' },
        { label: 'Clear All Screens' },
        { separator: true },
        { label: 'Export Diagnostics…' },
        { label: 'Settings…', accelerator: 'Cmd+,' }
    ];
    const width = estimatePopupWidth(items);
    const x = clampPopupX({ x: 722, right: 750, contentWidth: 760, items });
    assert.ok(x !== undefined);
    assert.equal(x, 750 - width);
    assert.ok(x + width <= 760 - 8);
});

test('clampPopupX prevents left-anchored menus near the right edge from spilling out', () => {
    const items = [
        { label: 'Xdebug', checked: false },
        { label: 'SSH', submenu: [] },
        { label: 'MCP Server (:3002)', checked: true }
    ];
    const width = estimatePopupWidth(items);
    const x = clampPopupX({ x: 690, contentWidth: 760, items });
    assert.ok(x !== undefined);
    assert.ok(x + width <= 760 - 8);
});

test('clampPopupX returns undefined when no coordinate is provided and clamps to left margin on narrow windows', () => {
    assert.equal(clampPopupX({ contentWidth: 760, items: [{ label: 'Test' }] }), undefined);
    assert.equal(clampPopupX({ right: 100, contentWidth: 200, items: [{ label: 'Very Long Label Here' }] }), 8);
});
