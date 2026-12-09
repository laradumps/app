<script lang="ts" setup>
import { usePayloadStore } from '@ui/stores/payload';
import { useScreenStore } from '@/store/screen';
import { Payload } from '@ui/types/Payload';
import DumpStream from '@ui/dumps/DumpStream.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import ListTail from '@/components/app/ListTail.vue';
import WelcomePage from '@/components/app/WelcomePage.vue';
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import { computed, onMounted, onUnmounted, provide, ref } from 'vue';
import { useMacNative } from '@/composables/useMacNative';
import { modKey, useNativeSkin } from '@ui/composables/useWindowsNative';
import { useDumpSelection } from '@ui/composables/useDumpSelection';

defineOptions({ name: 'DumpList' });

const props = withDefaults(
    defineProps<{
        dumpsBagFiltered: Payload[];
        groupedDumps: Record<string, Payload[]>;
        showWelcome?: boolean;
        emptyScreenExclude?: string[];
        containerClass?: string;
        groupStickyClass?: string;
        groupMarginClass?: string;
        screenName?: string;
    }>(),
    {
        showWelcome: true,
        emptyScreenExclude: () => []
    }
);

const payloadStore = usePayloadStore();
const screenStore = useScreenStore();
const listScreen = computed(() => props.screenName ?? screenStore.screen);
provide('screenName', listScreen);
const showEmpty = computed(
    () =>
        props.dumpsBagFiltered.length === 0 &&
        !props.emptyScreenExclude.includes(listScreen.value) &&
        !(listScreen.value === 'home' && payloadStore.payload.length === 0)
);
const showWelcomePage = computed(
    () => props.showWelcome && payloadStore.payload.length === 0 && listScreen.value === 'home'
);
const showTail = computed(() => props.dumpsBagFiltered.length > 0 && !showWelcomePage.value);
const screenDumpCount = computed(() => payloadStore.get(listScreen.value).length);

const macNative = useMacNative();
const nativeSkin = useNativeSkin();
const rootRef = ref<HTMLElement | null>(null);
const { selectedId, run } = useDumpSelection();
const visibleIds = () =>
    [...(rootRef.value?.querySelectorAll<HTMLElement>('#dumps-base .dump-cv') ?? [])]
        .map((el) => ({ id: el.id, top: el.getBoundingClientRect().top }))
        .sort((a, b) => a.top - b.top)
        .map(({ id }) => id);
const reveal = (id: string) =>
    rootRef.value?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
const onKeydown = (event: KeyboardEvent) => {
    if (!nativeSkin.value || listScreen.value !== screenStore.screen || !rootRef.value?.offsetParent) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog[open]')) return;
    const ids = visibleIds();
    const current = selectedId.value && ids.includes(selectedId.value) ? selectedId.value : null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!ids.length) return;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const index = current
            ? Math.min(Math.max(ids.indexOf(current) + step, 0), ids.length - 1)
            : step > 0
              ? 0
              : ids.length - 1;
        selectedId.value = ids[index];
        reveal(ids[index]);
        return;
    }
    if (!current) return;
    if (event.key === 'Escape') selectedId.value = null;
    else if (event.key === ' ' && !modKey(event)) {
        event.preventDefault();
        run(current, 'toggle');
    } else if (modKey(event) && event.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
        event.preventDefault();
        run(current, 'copy');
    } else if (modKey(event) && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        run(current, 'open');
    } else if ((event.key === 'Delete' || (macNative.value && event.key === 'Backspace')) && !modKey(event)) {
        event.preventDefault();
        const next = ids[ids.indexOf(current) + 1] ?? ids[ids.indexOf(current) - 1] ?? null;
        run(current, 'delete');
        selectedId.value = next;
    }
};

onMounted(() => {
    window.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown);
});
const stickyClass = computed(
    () => props.groupStickyClass ?? (showWelcomePage.value || nativeSkin.value ? 'sticky top-0' : 'sticky top-10')
);
</script>

<template>
    <div
        ref="rootRef"
        :class="[containerClass ?? 'flex flex-col shrink-0 rounded-sm text-base w-full min-h-full']"
    >
        <div id="top"></div>

        <ViewToolbar
            v-if="!showWelcomePage"
            v-show="!nativeSkin"
            class="sticky top-0 z-80 shrink-0 bg-base-200"
            :count="dumpsBagFiltered.length"
            noun="dump"
            :can-clear="screenDumpCount > 0"
            @clear="payloadStore.clear(listScreen)"
        />

        <div
            :class="{
                'w-full': dumpsBagFiltered.length === 0 && listScreen !== 'home',
                'flex flex-1 flex-col': showEmpty || showTail
            }"
        >
            <DumpStream
                :dumps-bag-filtered="dumpsBagFiltered"
                :grouped-dumps="groupedDumps"
                :group-sticky-class="stickyClass"
                :group-margin-class="groupMarginClass"
            />

            <EmptyHero
                v-if="showEmpty"
                class="flex-1"
                :screen="listScreen"
            />
            <ListTail
                v-else-if="showTail"
                :screen="listScreen"
            />
        </div>

        <div id="bottom"></div>

        <WelcomePage
            v-if="showWelcomePage"
            class="w-full flex-1"
        />
    </div>
</template>
