import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computed, nextTick, ref } from 'vue';
import type { RequestRecord } from '../../lens/request-tree';
import { useRequestSelection } from './useRequestSelection.ts';

const setup = (...ids: string[]) => {
    const list = ref(ids);
    const grouped = computed(() => ({
        requests: list.value.map((id) => ({ id }) as RequestRecord),
        byRequest: new Map(list.value.map((id) => [id, []]))
    }));
    return { list, ...useRequestSelection(grouped) };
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
