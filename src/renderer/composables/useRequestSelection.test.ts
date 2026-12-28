import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computed, nextTick, ref, type Ref } from 'vue';
import type { RequestRecord } from '../../lens/request-tree';
import { useRequestSelection } from './useRequestSelection.ts';

let count = 0;
const setup = (...ids: string[]) => open(`queries ${count++}`, ref(ids));
const open = (scope: string, list: Ref<string[]>) => {
    const grouped = computed(() => ({
        requests: list.value.map((id) => ({ id }) as RequestRecord),
        byRequest: new Map(list.value.map((id) => [id, []]))
    }));
    return { list, scope, ...useRequestSelection(grouped, () => scope) };
};

test('picking an older request does not call the ones already listed new', () => {
    const { select, newCount } = setup('a', 'b', 'c');
    select('a');
    assert.equal(newCount.value, 0);
});

test('only requests that arrive after the pick are new, until the list is opened', async () => {
    const { list, select, selectedId, newCount, markSeen } = setup('a', 'b');
    select('a');
    list.value = ['a', 'b', 'c'];
    await nextTick();
    assert.equal(selectedId.value, 'a');
    assert.equal(newCount.value, 1);
    markSeen();
    assert.equal(newCount.value, 0);
});

test('the latest request is followed again after going back to it', async () => {
    const { list, select, selectLatest, selectedId, newCount } = setup('a', 'b');
    select('a');
    selectLatest();
    list.value = ['a', 'b', 'c'];
    await nextTick();
    assert.equal(selectedId.value, 'c');
    assert.equal(newCount.value, 0);
});

test('a picked request that is gone falls back to the latest', async () => {
    const { list, select, selectedId } = setup('a', 'b');
    select('a');
    list.value = ['b', 'c'];
    await nextTick();
    assert.equal(selectedId.value, 'c');
});

test('the pick and what was seen survive leaving the view, for that project only', () => {
    const { list, scope, select } = setup('a', 'b');
    select('a');
    list.value = ['a', 'b', 'c'];
    const back = open(scope, list);
    assert.equal(back.selectedId.value, 'a');
    assert.equal(back.newCount.value, 1);
    assert.equal(open(`${scope} other`, list).selectedId.value, 'c');
    back.selectLatest();
    assert.equal(open(scope, list).selectedId.value, 'c');
});
