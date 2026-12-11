import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const template = (() => {
    const source = readFileSync(new URL('./tabs/TimelineTab.vue', import.meta.url), 'utf8');
    return source.slice(source.indexOf('<template>'));
})();

test('page metrics sit above the waterfall so the span list is the only scroller', () => {
    const waterfall = template.indexOf('data-lens-part="timeline-waterfall"');
    assert.ok(waterfall > 0);
    assert.ok(template.indexOf('serverTiming') < waterfall);
    assert.ok(template.indexOf('pageLoad') < waterfall);

    const afterWaterfall = template.slice(
        template.indexOf('</div>', template.indexOf('<SpanWaterfall')) + '</div>'.length
    );
    assert.equal(afterWaterfall.replace(/\s+/g, ''), '</div></template>');
});

test('the waterfall block can shrink to the drawer height', () => {
    assert.match(template, /class="flex min-h-0 flex-1 flex-col"\s+data-lens-part="timeline-waterfall"/);
});
