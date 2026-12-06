<script setup lang="ts">
import { openSettings } from '@/composables/usePages';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePausePayloadStore } from '@/store/pauses';
import { useSettingsStore } from '@ui/stores/settings';

type Item = { action: string; label: string; keys?: string } | 'separator';

const { t } = useI18n();
const pauseStore = usePausePayloadStore();
const settingsStore = useSettingsStore();
const root = ref<HTMLElement | null>(null);
const openMenu = ref<number | null>(null);
const activeRootIndex = ref(0);
let menuCommitted = false;
let restoringFocus = false;

// Only actions the app already has, with the shortcuts the user configured. The menu bar adds no key bindings.
const menus = computed<{ label: string; items: Item[] }[]>(() => {
    const keys = settingsStore.settings.shortcuts;
    return [
        {
            label: t('theme_menu.file'),
            items: [
                { action: 'clear', label: t('settings.shortcut.clear'), keys: keys?.clear_all?.originalValue }
            ]
        },
        {
            label: t('theme_menu.edit'),
            items: [
                {
                    action: 'search',
                    label: t('settings.shortcut.globalSearch'),
                    keys: keys?.global_search?.originalValue
                }
            ]
        },
        {
            label: t('theme_menu.view'),
            items: [
                { action: 'pause', label: pauseStore.is_paused ? t('theme_menu.resume') : t('theme_menu.pause') },
                {
                    action: 'always-on-top',
                    label: t('settings.shortcut.alwaysOnTop'),
                    keys: keys?.always_on_top?.originalValue
                }
            ]
        },
        {
            label: t('theme_menu.help'),
            items: [
                { action: 'docs', label: t('theme_menu.docs') },
                { action: 'settings', label: t('settings.settings') }
            ]
        }
    ];
});

const rootButtons = () => [...(root.value?.querySelectorAll<HTMLElement>('[data-menu-root]') ?? [])];
const menuItems = () => [...(root.value?.querySelectorAll<HTMLElement>('[role="menu"] button') ?? [])];

const closeMenu = (restoreFocus = false) => {
    const index = openMenu.value ?? activeRootIndex.value;
    openMenu.value = null;
    menuCommitted = false;
    if (restoreFocus) {
        activeRootIndex.value = index;
        restoringFocus = true;
        rootButtons()[index]?.focus();
        requestAnimationFrame(() => (restoringFocus = false));
    }
};

const onFocusOut = (event: FocusEvent) => {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeMenu();
};

const onOutsidePointerDown = (event: PointerEvent) => {
    if (!root.value?.contains(event.target as Node)) closeMenu();
};

const run = (action: string) => {
    closeMenu(true);
    switch (action) {
        case 'clear':
            window.dispatchEvent(new Event('ld-clear-all'));
            break;
        case 'search':
            window.dispatchEvent(new Event('ld-open-search'));
            break;
        case 'pause':
            pauseStore.toggle();
            break;
        case 'always-on-top':
            window.dispatchEvent(new Event('ld-toggle-always-on-top'));
            break;
        case 'docs':
            window.ipcRenderer.send('main:openLink', 'https://laradumps.dev/docs');
            break;
        case 'settings':
            openSettings();
            break;
    }
};

onMounted(() => document.addEventListener('pointerdown', onOutsidePointerDown));
onUnmounted(() => document.removeEventListener('pointerdown', onOutsidePointerDown));

const focusRoot = (index: number) => {
    activeRootIndex.value = (index + menus.value.length) % menus.value.length;
    rootButtons()[activeRootIndex.value]?.focus();
};

const onRootKeydown = (event: KeyboardEvent, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        focusRoot(index + (event.key === 'ArrowRight' ? 1 : -1));
    } else if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu.value = index;
        menuCommitted = true;
        requestAnimationFrame(() => menuItems()[0]?.focus());
    } else if (event.key === 'Escape') {
        closeMenu();
    }
};

const onRootFocus = (index: number) => {
    activeRootIndex.value = index;
    // Moving across the bar keeps a menu open; a fresh focus (Tab) does not open one.
    if (!restoringFocus && openMenu.value !== null && openMenu.value !== index) {
        openMenu.value = index;
        menuCommitted = false;
    }
};

const onRootClick = (index: number, event: MouseEvent) => {
    if (openMenu.value === index) {
        if (event.detail > 0 && !menuCommitted) menuCommitted = true;
        else closeMenu();
        return;
    }
    openMenu.value = index;
    menuCommitted = true;
};

const onRootHover = (index: number) => {
    if (openMenu.value !== null) focusRoot(index);
};

const onMenuKeydown = (event: KeyboardEvent) => {
    if (!(event.target as HTMLElement).closest('[role="menu"]')) return;
    const items = menuItems();
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        items[(current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        (event.key === 'Home' ? items[0] : items.at(-1))?.focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        focusRoot((openMenu.value ?? activeRootIndex.value) + (event.key === 'ArrowRight' ? 1 : -1));
        requestAnimationFrame(() => menuItems()[0]?.focus());
    }
};
</script>

<template>
    <nav
        ref="root"
        role="menubar"
        :aria-label="$t('theme_menu.label')"
        data-ld-part="menu"
        class="ld-menubar"
        @keydown="onMenuKeydown"
        @focusout="onFocusOut"
    >
        <div
            v-for="(menu, index) in menus"
            :key="index"
            role="none"
            class="ld-menu-root"
            @mouseenter="onRootHover(index)"
        >
            <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                :aria-expanded="openMenu === index"
                :tabindex="activeRootIndex === index ? 0 : -1"
                data-menu-root
                @focus="onRootFocus(index)"
                @click="onRootClick(index, $event)"
                @keydown="onRootKeydown($event, index)"
            >
                {{ menu.label }}
            </button>
            <div
                v-if="openMenu === index"
                role="menu"
                :aria-label="menu.label"
                class="ld-menu-popup"
            >
                <template
                    v-for="(item, itemIndex) in menu.items"
                    :key="itemIndex"
                >
                    <hr v-if="item === 'separator'" />
                    <button
                        v-else
                        type="button"
                        role="menuitem"
                        tabindex="-1"
                        data-ld-part="menu-item"
                        @click="run(item.action)"
                    >
                        {{ item.label }}
                        <kbd
                            v-if="item.keys"
                            aria-hidden="true"
                            >{{ item.keys }}</kbd
                        >
                    </button>
                </template>
            </div>
        </div>
    </nav>
</template>
