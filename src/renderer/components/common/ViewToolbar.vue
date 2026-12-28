<script setup lang="ts">
import {
    computed,
    inject,
    onActivated,
    onBeforeUpdate,
    onDeactivated,
    onMounted,
    onUnmounted,
    ref,
    useSlots,
    watchEffect,
    type Ref
} from 'vue';
import { useNativeSkin } from '@ui/composables/useWindowsNative';
import { activeView } from '@/composables/useActiveView';
import { TrashIcon } from '@heroicons/vue/24/outline';
import IconButton from '@ui/components/IconButton.vue';
import { useScreenStore } from '@/store/screen';
import { isViewer } from '../../../shared/platform';

const props = withDefaults(
    defineProps<{
        count?: number;
        noun?: string;
        canClear?: boolean;
        onClear?: () => void;
        dense?: boolean;
        clearButton?: boolean;
    }>(),
    { noun: '', dense: false, clearButton: true }
);

const root = ref<HTMLElement | null>(null);
const screenStore = useScreenStore();
const screenName = inject<Ref<string> | null>('screenName', null);

const onClearShortcut = () => {
    if (props.onClear && props.canClear && root.value?.isConnected && screenName?.value === screenStore.screen) {
        props.onClear();
    }
};

onMounted(() => {
    window.ipcRenderer.on('app:local-shortcut-execute::clear_screen', onClearShortcut);
    window.addEventListener('ld-clear-screen', onClearShortcut);
});
onUnmounted(() => {
    window.ipcRenderer.removeListener('app:local-shortcut-execute::clear_screen', onClearShortcut);
    window.removeEventListener('ld-clear-screen', onClearShortcut);
});

const pluralize = (word: string): string => {
    if (/[^aeiou]y$/i.test(word)) return word.slice(0, -1) + 'ies';
    if (/(s|x|z|ch|sh)$/i.test(word)) return word + 'es';
    return word + 's';
};

const countLabel = computed(() => {
    if (props.count === undefined) return '';
    if (!props.noun) return String(props.count);
    const word = props.count === 1 ? props.noun : pluralize(props.noun);
    return `${props.count} ${word}`;
});

const nativeSkin = useNativeSkin();
const slots = useSlots();
const readExtras = () =>
    Boolean(slots.title || slots.chips || slots.filter || slots.more || slots.pause || slots.right);
const hasExtras = ref(readExtras());
onBeforeUpdate(() => {
    hasExtras.value = readExtras();
});
const owner = Symbol('ViewToolbar');
const kept = ref(false);
const release = () => {
    if (activeView.value?.owner === owner) activeView.value = null;
};
onDeactivated(() => {
    kept.value = true;
    release();
});
onActivated(() => {
    kept.value = false;
});
watchEffect(() => {
    if (kept.value || !screenName?.value || screenName.value !== screenStore.screen) return;
    activeView.value = {
        owner,
        screen: screenName.value,
        count: props.count,
        label: props.count === 0 && props.noun ? `No ${pluralize(props.noun)}` : countLabel.value,
        canClear: Boolean(props.onClear && props.canClear)
    };
});
onUnmounted(release);
</script>

<template>
    <div
        v-show="!nativeSkin || hasExtras"
        ref="root"
        data-ld-part="toolbar"
        class="@container relative z-80 flex items-center w-full border-b"
        :class="
            dense
                ? 'h-9 pl-4 pr-2.5 gap-2 border-base-content/[0.08] bg-base-content/[0.02]'
                : 'h-10 pl-4 pr-2.5 gap-3 border-base-content/[0.06]'
        "
    >
        <div class="flex flex-1 items-center gap-2 min-w-0">
            <slot name="title" />

            <span
                v-if="count !== undefined && !nativeSkin"
                class="shrink-0 tabular-nums whitespace-nowrap select-none"
                :class="$slots.title ? 'text-xs text-base-content/40' : 'text-ld-md font-semibold text-base-content/90'"
            >
                {{ countLabel }}
            </span>

            <div class="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none]">
                <slot name="chips" />
            </div>
        </div>

        <div
            class="flex items-center shrink-0"
            :class="dense ? 'gap-1.5' : 'gap-0.5'"
        >
            <slot name="filter" />
            <slot name="more" />
            <slot name="pause" />
            <slot name="right" />
            <IconButton
                v-if="clearButton && onClear && !isViewer && !nativeSkin"
                :label="$t('clear_screen')"
                variant="danger"
                :disabled="!canClear"
                @click="onClear()"
            >
                <TrashIcon class="w-4" />
            </IconButton>
        </div>
    </div>
</template>
