<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { IpcRendererEvent } from 'electron';
import { useI18n } from 'vue-i18n';
import { InformationCircleIcon } from '@heroicons/vue/24/outline';
import { ipc } from '@/ipc/client';
import { isSpecialEnvironment } from '@/constants';
import { useObserverSwitches } from '@/composables/useObserverSwitches';
import { useProjectShelfStore } from '@/store/project-shelf';
import { useScreenStore } from '@/store/screen';
import { useSplitPanesStore } from '@/store/split-panes';
import { idleObservers, lastEntryAt, markOpened, totalOf } from '@/utils/projectActivity';
import { useCurrentProject } from '@ui/stores/current-project';

type Observer = { value: string; name: string; selected: boolean };

defineProps<{ alignEnd?: boolean }>();

const { t, locale } = useI18n();
const currentProject = useCurrentProject();
const shelfStore = useProjectShelfStore();
const screenStore = useScreenStore();
const splitPanesStore = useSplitPanesStore();
const { setObserver } = useObserverSwitches();

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const button = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const observers = ref<Observer[]>([]);
const runtime = ref<string | null>(null);
const now = ref(Date.now());

const path = computed(() => currentProject.projectInfo?.path ?? '');
const visible = computed(() => [
    screenStore.screen,
    ...(splitPanesStore.splitConfig ? [splitPanesStore.splitConfig.screenName] : []),
    ...screenStore.detachedOf(shelfStore.shown)
]);
const idle = computed(() =>
    idleObservers(
        path.value,
        observers.value.filter((observer) => observer.selected).map((observer) => observer.value),
        now.value
    )
);
const label = computed(() =>
    [t('projects.info'), idle.value.length && t('projects.idle_hint')].filter(Boolean).join(', ')
);

const language = computed(() => locale.value.replace('_', '-'));
const number = (value: number) => value.toLocaleString(language.value);
const minutes = (value: number) => {
    const hours = value >= 120;
    return new Intl.NumberFormat(language.value, {
        style: 'unit',
        unit: hours ? 'hour' : 'minute',
        unitDisplay: 'long',
        maximumFractionDigits: 0
    }).format(hours ? value / 60 : value);
};
const ago = computed(() => {
    const at = lastEntryAt(path.value);
    if (at === null) return t('projects.no_entries');
    const seconds = Math.max(0, Math.round((now.value - at) / 1000));
    const format = new Intl.RelativeTimeFormat(language.value, { numeric: 'auto' });
    if (seconds < 60) return format.format(-seconds, 'second');
    if (seconds < 3600) return format.format(-Math.round(seconds / 60), 'minute');
    return format.format(-Math.round(seconds / 3600), 'hour');
});
const rows = computed(() =>
    observers.value.map((observer) => ({ ...observer, total: now.value && totalOf(path.value, observer.value) }))
);
const nameOf = (value: string) => observers.value.find((observer) => observer.value === value)?.name ?? value;

const look = () => {
    markOpened(shelfStore.shown, visible.value);
    now.value = Date.now();
};
watch([() => shelfStore.shown, visible], ([shown, screens], [before, left]) => {
    markOpened(before, left);
    markOpened(shown, screens);
    now.value = Date.now();
});

const turn = (value: string, on: boolean) => {
    const observer = observers.value.find((item) => item.value === value);
    if (observer) observer.selected = on;
    setObserver(value, on);
};
const turnOff = (value: string) => {
    turn(value, false);
    panel.value?.focus();
};

const onObservers = (_event: IpcRendererEvent, list: Observer[]) => {
    if (Array.isArray(list)) observers.value = list.filter(({ value }) => !isSpecialEnvironment(value));
};

const close = (refocus = false) => {
    open.value = false;
    if (refocus) button.value?.focus();
};
const toggle = async () => {
    if (open.value) return close();
    look();
    open.value = true;
    window.ipcRenderer.send('storage.get-environments', path.value);
    await nextTick();
    panel.value?.focus();
};
const onOutside = (event: PointerEvent) => {
    if (open.value && !root.value?.contains(event.target as Node)) close();
};

watch(
    path,
    async (value) => {
        close();
        runtime.value = null;
        const found = value ? await ipc.invoke('main:project-runtime', value).catch(() => null) : null;
        if (value === path.value) runtime.value = found as string | null;
    },
    { immediate: true }
);

let slow: ReturnType<typeof setInterval>;
let fast: ReturnType<typeof setInterval>;
onMounted(() => {
    window.ipcRenderer.on('storage.get-environments.reply', onObservers);
    window.addEventListener('pointerdown', onOutside, true);
    slow = setInterval(look, 30_000);
    fast = setInterval(() => open.value && look(), 1000);
});
onUnmounted(() => {
    window.ipcRenderer.off('storage.get-environments.reply', onObservers);
    window.removeEventListener('pointerdown', onOutside, true);
    clearInterval(slow);
    clearInterval(fast);
});
</script>

<template>
    <div
        v-if="path"
        ref="root"
        class="relative shrink-0 [-webkit-app-region:no-drag]"
        @keydown.esc.stop="close(true)"
    >
        <button
            ref="button"
            type="button"
            data-ld-part="project-info"
            :title="label"
            :aria-label="label"
            :aria-expanded="open"
            aria-haspopup="dialog"
            class="relative grid size-7 place-items-center rounded-md text-base-content/60 hover:bg-base-content/8 hover:text-base-content focus-visible:outline-2 focus-visible:outline-base-content"
            @click="toggle"
        >
            <InformationCircleIcon
                class="size-4"
                aria-hidden="true"
            />
            <span
                v-if="idle.length"
                data-ld-part="project-idle"
                aria-hidden="true"
                class="absolute top-0.5 right-0.5 size-2 rounded-full bg-warning ring-2 ring-base-200"
            ></span>
        </button>
        <div
            v-if="open"
            ref="panel"
            role="dialog"
            tabindex="-1"
            :aria-label="$t('projects.info')"
            data-ld-part="project-info-panel"
            class="dropdown-content absolute top-full z-200 mt-1 max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-ld-lg border border-base-content/15 bg-base-100 text-ld-sm text-base-content shadow-xl outline-none"
            :class="alignEnd ? 'right-0' : 'left-0'"
        >
            <div class="p-3">
                <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
                    <template v-if="runtime">
                        <dt class="text-base-content/70">{{ $t('projects.runs_in') }}</dt>
                        <dd class="text-right">{{ $t(`projects.runtime.${runtime}`) }}</dd>
                    </template>
                    <dt class="text-base-content/70">{{ $t('projects.folder') }}</dt>
                    <dd
                        class="truncate text-right font-mono text-ld-xs leading-5"
                        :title="path"
                        dir="rtl"
                    >
                        <bdi>{{ path }}</bdi>
                    </dd>
                    <dt class="text-base-content/70">{{ $t('projects.last_entry') }}</dt>
                    <dd class="text-right">{{ ago }}</dd>
                </dl>
                <div
                    v-for="item in idle"
                    :key="item.screen"
                    data-ld-part="project-idle-note"
                    class="mt-3 flex items-center gap-3 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-2"
                >
                    <p class="min-w-0 flex-1 first-letter:uppercase">
                        {{
                            $t(
                                'projects.idle',
                                {
                                    name: nameOf(item.screen),
                                    count: number(item.waiting),
                                    time: minutes(Math.floor((now - item.since) / 60_000))
                                },
                                item.waiting
                            )
                        }}
                    </p>
                    <button
                        type="button"
                        class="btn btn-xs shrink-0"
                        @click="turnOff(item.screen)"
                    >
                        {{ $t('projects.turn_off') }}
                    </button>
                </div>
                <div class="mt-3 border-t border-base-content/10 pt-2">
                    <p
                        v-if="!rows.length"
                        class="text-base-content/70"
                    >
                        {{ $t('projects.no_config') }}
                    </p>
                    <label
                        v-for="row in rows"
                        :key="row.value"
                        class="-mx-1.5 flex h-7 cursor-pointer items-center gap-2 rounded-md px-1.5 hover:bg-base-content/8"
                    >
                        <span class="flex-1 truncate capitalize">{{ row.name }}</span>
                        <span
                            v-if="row.total"
                            class="tabular-nums text-ld-xs text-base-content/70"
                            >{{ number(row.total) }}</span
                        >
                        <input
                            type="checkbox"
                            class="toggle toggle-xs toggle-accent shrink-0"
                            :checked="row.selected"
                            @change="turn(row.value, ($event.target as HTMLInputElement).checked)"
                        />
                    </label>
                </div>
            </div>
        </div>
    </div>
</template>
