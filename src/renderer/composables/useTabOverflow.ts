import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { useScreenStore } from '@/store/screen';

interface TabOverflowOptions {
    tablist: Ref<HTMLElement | null>;
    isVertical: Ref<boolean>;
    hasUnseen: (screenName: string) => boolean;
    unseen: () => string[];
}

export function useTabOverflow({ tablist, isVertical, hasUnseen, unseen }: TabOverflowOptions) {
    const screenStore = useScreenStore();

    const hiddenUnseen = ref<{ left: string | null; right: string | null }>({ left: null, right: null });
    const tabOverflow = ref({ left: false, right: false });

    const updateHiddenUnseen = () => {
        const list = tablist.value;
        const hidden: { left: string | null; right: string | null } = { left: null, right: null };

        if (list && !isVertical.value) {
            const box = list.getBoundingClientRect();

            for (const tab of list.querySelectorAll<HTMLElement>('[data-screen]')) {
                const name = tab.dataset.screen!;
                if (!hasUnseen(name)) continue;

                const rect = tab.getBoundingClientRect();
                const middle = rect.left + rect.width / 2;

                if (middle < box.left) hidden.left = name;
                else if (middle > box.right - 12 && !hidden.right) hidden.right = name;
            }
        }

        hiddenUnseen.value = hidden;
        tabOverflow.value =
            list && !isVertical.value
                ? {
                      left: list.scrollLeft > 1,
                      right: list.scrollLeft + list.clientWidth < list.scrollWidth - 1
                  }
                : { left: false, right: false };
    };

    const scrollTabs = (side: 'left' | 'right') => {
        if (hiddenUnseen.value[side]) return revealTab(hiddenUnseen.value[side]);
        const list = tablist.value;
        list?.scrollBy({ left: (side === 'left' ? -1 : 1) * list.clientWidth * 0.75, behavior: 'smooth' });
    };

    let tablistResize: ResizeObserver | null = null;
    onMounted(() => {
        tablistResize = new ResizeObserver(() => updateHiddenUnseen());
        if (tablist.value) tablistResize.observe(tablist.value);
    });
    onUnmounted(() => tablistResize?.disconnect());

    const tablistMask = computed(() => {
        const left = tabOverflow.value.left ? 'transparent 18px, #000 48px' : '#000 0px';
        const right = tabOverflow.value.right ? '#000 calc(100% - 48px), transparent calc(100% - 18px)' : '#000 100%';

        return `linear-gradient(to right, ${left}, ${right})`;
    });

    const revealTab = (name: string | null) =>
        name &&
        tablist.value
            ?.querySelector<HTMLElement>(`[data-screen="${CSS.escape(name)}"]`)
            ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });

    watch(
        [
            () => unseen().join(),
            () =>
                screenStore
                    .allVisible()
                    .map((screen) => screen.screen_name)
                    .join(),
            isVertical
        ],
        () => nextTick(updateHiddenUnseen)
    );

    onMounted(() => window.addEventListener('resize', updateHiddenUnseen));
    onUnmounted(() => window.removeEventListener('resize', updateHiddenUnseen));

    return { hiddenUnseen, tabOverflow, tablistMask, scrollTabs, updateHiddenUnseen };
}
