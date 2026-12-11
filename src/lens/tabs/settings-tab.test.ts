import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('every settings switch keeps its hidden checkbox inside its own row', () => {
    const source = readFileSync(new URL('./SettingsTab.vue', import.meta.url), 'utf8');
    const labels = source.match(/<label\b[\s\S]*?<\/label>/g) ?? [];
    const switches = labels.filter((label) => label.includes('class="sr-only"'));

    assert.ok(switches.length >= 7);
    for (const label of switches) {
        const staticClass = label.match(/^<label\b[^>]*?\sclass="([^"]*)"/)?.[1] ?? '';
        assert.ok(
            staticClass.split(/\s+/).includes('relative'),
            `a label with an sr-only checkbox must be relative, or focusing it scrolls the drawer: ${staticClass}`
        );
    }
});
