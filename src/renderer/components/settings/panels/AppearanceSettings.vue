<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@ui/stores/settings';
import { useSettingsSave } from '@/composables/useSettingsSave';
import SettingsRow from '../SettingsRow.vue';
import SelectInput from '@/components/common/SelectInput.vue';
import { appPlatform } from '../../../../shared/platform';
import {
    CODE_FONT_SIZES,
    UI_FONT_OPTIONS,
    codeFontForUi,
    resolveCodeFontSize,
    resolveCodeFontStack,
    resolveUiFontId,
    resolveUiFontStack
} from '../../../../shared/settings/code-font';
import classicIcon from '../../../../img/app-icons/classic.png';
import carbonIcon from '../../../../img/app-icons/carbon.png';
import callIcon from '../../../../img/app-icons/call.png';
import consoleIcon from '../../../../img/app-icons/console.png';

const settingsStore = useSettingsStore();
const { save } = useSettingsSave();
const { t } = useI18n();

const layoutOptions = computed(() => [
    { value: 'horizontal', label: t('settings.layout_top'), side: false },
    { value: 'vertical', label: t('settings.layout_side'), side: true }
]);

const appIcons = [
    { value: 'classic', label: 'Classic', src: classicIcon },
    { value: 'carbon', label: 'Carbon', src: carbonIcon },
    { value: 'call', label: 'ds()', src: callIcon },
    { value: 'console', label: 'Console', src: consoleIcon }
];

const saveAppIcon = async () => {
    window.ipcRenderer.send('main:set-app-icon', settingsStore.settings.app_icon);
    await save();
};

const platform = appPlatform;
const blurSupported = platform === 'darwin' || platform === 'win32';
const isWindows = platform === 'win32';

const saveWindowBlur = async () => {
    if (!settingsStore.settings.window_blur) {
        settingsStore.settings.window_opacity = 100;
        settingsStore.applyWindowBlur(false);
        window.ipcRenderer.send('main:set-window-opacity', 100);
    }
    await settingsStore.update();
    window.ipcRenderer.send('main:relaunch-for-blur');
};

const saveWindowsMaterial = async () => {
    window.ipcRenderer.send('main:set-background-material', settingsStore.settings.window_blur_mode);
    await settingsStore.update();
};
const windowsMaterialValue = computed({
    get: () =>
        ['mica', 'tabbed', 'acrylic'].includes(settingsStore.settings.window_blur_mode)
            ? settingsStore.settings.window_blur_mode
            : 'mica',
    set: (value) => (settingsStore.settings.window_blur_mode = value)
});

const previewWindowOpacity = () => {
    window.ipcRenderer.send('main:set-window-opacity', settingsStore.settings.window_opacity);
};

const saveWindowOpacity = async () => {
    previewWindowOpacity();
    await settingsStore.update();
};

const currentUiFont = computed({
    get: () => resolveUiFontId(settingsStore.settings.ui_font),
    set: (value) => {
        settingsStore.settings.ui_font = value;
        settingsStore.settings.code_font = codeFontForUi(value);
    }
});

const currentCodeFontSize = computed({
    get: () => resolveCodeFontSize(settingsStore.settings.code_font_size, platform),
    set: (value) => (settingsStore.settings.code_font_size = value)
});

const previewUiFontStack = computed(() => resolveUiFontStack(currentUiFont.value, platform));
const previewFontStack = computed(() => resolveCodeFontStack(codeFontForUi(currentUiFont.value), platform));

const fontBadge = (kind?: string) => {
    if (kind === 'pair') return 'UI + Mono';
    if (kind === 'mono') return 'Mono';
    return 'OS';
};

const setCodeFontSize = async (size: (typeof CODE_FONT_SIZES)[number]) => {
    currentCodeFontSize.value = size;
    await save();
};
</script>

<template>
    <div>
        <SettingsRow
            :label="$t('settings.app_font')"
            :hint="$t('settings.app_font_hint')"
        >
            <div class="w-48">
                <SelectInput
                    v-model="currentUiFont"
                    @change="save()"
                >
                    <option
                        v-for="option in UI_FONT_OPTIONS"
                        :key="option.id"
                        :value="option.id"
                        :data-font="resolveUiFontStack(option.id, platform)"
                        :data-badge="fontBadge(option.kind)"
                    >
                        {{ option.id === 'system' ? $t('settings.code_font_system') : option.label }}
                    </option>
                </SelectInput>
            </div>
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.font_size')"
            :hint="$t('settings.font_size_hint')"
        >
            <div
                role="radiogroup"
                :aria-label="$t('settings.font_size')"
                class="tabs tabs-box tabs-xs"
            >
                <button
                    v-for="size in CODE_FONT_SIZES"
                    :key="size"
                    type="button"
                    role="radio"
                    :aria-checked="currentCodeFontSize === size"
                    class="tab tabular-nums"
                    :class="{ 'tab-active font-medium': currentCodeFontSize === size }"
                    @click="setCodeFontSize(size)"
                >
                    {{ size }}px
                </button>
            </div>
        </SettingsRow>

        <div class="mb-3 rounded-lg border border-base-content/10 bg-base-content/[0.03] px-3.5 py-2.5">
            <div
                class="mb-1.5 flex items-center gap-2 text-base-content/60"
                :style="{ fontFamily: previewUiFontStack, fontSize: `${Math.max(10, currentCodeFontSize - 1)}px` }"
            >
                <span class="size-2 rounded-full bg-info"></span>
                <span class="font-medium text-base-content/90">UserController.php:42</span>
                <span class="ml-auto uppercase tracking-wide text-base-content/40">OBJECT</span>
                <span class="tabular-nums text-base-content/50">20:57:04</span>
            </div>
            <pre
                class="sf-dump m-0! p-0! bg-transparent!"
                :style="{ fontFamily: previewFontStack, fontSize: `${currentCodeFontSize}px`, lineHeight: 1.55 }"
            ><span class="ld-hash"><span class="sf-dump-toggle">▾ </span><span class="sf-dump-note">App\Models\User</span><span class="sf-dump-ref"> #15</span><div class="ld-children"><div><span class="sf-dump-toggle">▾ </span><span class="sf-dump-protected">#attributes</span>: <span class="ld-hash"><span class="sf-dump-note">array:3</span><div class="ld-children"><div><span class="ld-caret-space">  </span><span class="sf-dump-key">id</span>: <span class="sf-dump-num">42</span></div><div><span class="ld-caret-space">  </span><span class="sf-dump-key">name</span>: <span class="sf-dump-str">"Luan Freitas"</span></div><div><span class="ld-caret-space">  </span><span class="sf-dump-key">active</span>: <span class="sf-dump-const">true</span></div></div></span></div></div></span></pre>
        </div>

        <SettingsRow :label="$t('settings.screen_layout')">
            <div
                role="radiogroup"
                :aria-label="$t('settings.screen_layout')"
                class="grid grid-cols-2 gap-2 w-64 max-w-full"
            >
                <label
                    v-for="option in layoutOptions"
                    :key="option.value"
                    class="flex flex-col gap-1.5 p-1.5 rounded-lg border cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                    :class="
                        settingsStore.settings.screen_layout === option.value
                            ? 'border-primary'
                            : 'border-base-300 hover:border-base-content/30'
                    "
                >
                    <input
                        type="radio"
                        name="screen_layout"
                        class="sr-only"
                        :value="option.value"
                        v-model="settingsStore.settings.screen_layout"
                        @change="save()"
                    />
                    <span
                        aria-hidden="true"
                        class="flex h-14 rounded-md overflow-hidden bg-base-300"
                        :class="option.side ? 'flex-row' : 'flex-col'"
                    >
                        <span
                            class="flex gap-1 p-1.5 border-base-content/10"
                            :class="option.side ? 'flex-col border-r' : 'flex-row border-b'"
                        >
                            <span
                                v-for="tab in 3"
                                :key="tab"
                                class="h-1 rounded-sm"
                                :class="[option.side ? 'w-5' : 'w-3', tab === 1 ? 'bg-primary' : 'bg-base-content/30']"
                            ></span>
                        </span>
                        <span class="flex-1 flex flex-col gap-1 p-1.5">
                            <span class="h-1 w-4/5 rounded-sm bg-base-content/15"></span>
                            <span class="h-1 w-3/5 rounded-sm bg-base-content/15"></span>
                            <span class="h-1 w-2/3 rounded-sm bg-base-content/15"></span>
                        </span>
                    </span>
                    <span class="text-xs font-medium">{{ option.label }}</span>
                </label>
            </div>
        </SettingsRow>

        <SettingsRow :label="$t('settings.show_screen_icons')">
            <input
                type="checkbox"
                class="toggle toggle-sm toggle-accent"
                :aria-label="$t('settings.show_screen_icons')"
                v-model="settingsStore.settings.show_screen_icons"
                @change="save()"
            />
        </SettingsRow>

        <SettingsRow
            :label="$t('settings.app_icon')"
            :hint="$t('settings.app_icon_hint')"
        >
            <div
                role="radiogroup"
                :aria-label="$t('settings.app_icon')"
                class="flex flex-wrap gap-2"
            >
                <label
                    v-for="icon in appIcons"
                    :key="icon.value"
                    class="flex w-16 flex-col items-center gap-1 rounded-lg border p-1.5 cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                    :class="
                        (settingsStore.settings.app_icon ?? 'classic') === icon.value
                            ? 'border-primary'
                            : 'border-base-300 hover:border-base-content/30'
                    "
                >
                    <input
                        type="radio"
                        name="app_icon"
                        class="sr-only"
                        :value="icon.value"
                        v-model="settingsStore.settings.app_icon"
                        @change="saveAppIcon()"
                    />
                    <img
                        :src="icon.src"
                        alt=""
                        class="size-10"
                        draggable="false"
                    />
                    <span class="text-xs font-medium">{{ icon.label }}</span>
                </label>
            </div>
        </SettingsRow>

        <template v-if="blurSupported">
            <SettingsRow
                :label="$t('settings.window_blur')"
                :hint="isWindows ? $t('settings.window_blur_hint_win') : ''"
            >
                <input
                    type="checkbox"
                    class="toggle toggle-sm toggle-accent"
                    :aria-label="$t('settings.window_blur')"
                    v-model="settingsStore.settings.window_blur"
                    @change="saveWindowBlur()"
                />
            </SettingsRow>

            <div
                v-if="settingsStore.settings.window_blur"
                class="mb-3 flex flex-wrap items-center gap-4 rounded-lg border border-base-content/10 bg-base-content/[0.03] p-3"
            >
                <div
                    aria-hidden="true"
                    class="relative mx-auto h-20 w-28 shrink-0 overflow-hidden rounded-md ring-1 ring-base-content/10"
                    :style="{ opacity: settingsStore.settings.window_opacity / 100 }"
                >
                    <div class="glass-preview-backdrop absolute -inset-2"></div>
                    <div
                        class="absolute inset-2 flex flex-col gap-1 rounded p-1.5 ring-1 ring-base-content/10"
                        :style="{
                            backgroundColor: `color-mix(in oklab, var(--color-base-100) ${settingsStore.settings.window_blur_opacity}%, transparent)`
                        }"
                    >
                        <span class="h-1 w-3/4 rounded-sm bg-base-content/50"></span>
                        <span class="h-1 w-1/2 rounded-sm bg-base-content/30"></span>
                        <span class="h-1 w-2/3 rounded-sm bg-base-content/30"></span>
                    </div>
                </div>

                <div
                    class="grid min-w-[min(14rem,100%)] flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 text-xs"
                >
                    <template v-if="isWindows">
                        <span class="whitespace-nowrap text-base-content/70">{{
                            $t('settings.window_blur_mode')
                        }}</span>
                        <SelectInput
                            v-model="windowsMaterialValue"
                            @change="saveWindowsMaterial()"
                        >
                            <option value="mica">Mica</option>
                            <option value="tabbed">Mica Alt</option>
                            <option value="acrylic">Acrylic</option>
                        </SelectInput>
                    </template>
                    <template v-else>
                        <span class="whitespace-nowrap text-base-content/70">{{
                            $t('settings.window_blur_mode')
                        }}</span>
                        <SelectInput
                            v-model="settingsStore.settings.window_blur_mode"
                            @change="saveWindowBlur()"
                        >
                            <option value="fullscreen-ui">{{ $t('settings.window_blur_mode_glass') }}</option>
                            <option value="hud">{{ $t('settings.window_blur_mode_hud') }}</option>
                            <option value="sidebar">{{ $t('settings.window_blur_mode_sidebar') }}</option>
                            <option value="under-window">{{ $t('settings.window_blur_mode_subtle') }}</option>
                        </SelectInput>
                    </template>

                    <span class="whitespace-nowrap text-base-content/70">{{ $t('settings.window_blur_opacity') }}</span>
                    <div class="flex items-center gap-2">
                        <input
                            type="range"
                            min="0"
                            max="100"
                            step="5"
                            class="range range-xs range-accent flex-1"
                            :aria-label="$t('settings.window_blur_opacity')"
                            v-model.number="settingsStore.settings.window_blur_opacity"
                            @change="save()"
                        />
                        <span class="w-9 text-right tabular-nums"
                            >{{ settingsStore.settings.window_blur_opacity }}%</span
                        >
                    </div>

                    <span class="whitespace-nowrap text-base-content/70">{{ $t('settings.window_opacity') }}</span>
                    <div class="flex items-center gap-2">
                        <input
                            type="range"
                            min="30"
                            max="100"
                            step="5"
                            class="range range-xs range-accent flex-1"
                            :aria-label="$t('settings.window_opacity')"
                            v-model.number="settingsStore.settings.window_opacity"
                            @input="previewWindowOpacity()"
                            @change="saveWindowOpacity()"
                        />
                        <span class="w-9 text-right tabular-nums">{{ settingsStore.settings.window_opacity }}%</span>
                    </div>

                    <p
                        v-if="settingsStore.settings.window_opacity < 100"
                        class="col-span-2 text-warning"
                    >
                        {{ $t('settings.window_opacity_hint') }}
                    </p>
                </div>
            </div>
        </template>
    </div>
</template>

<style scoped>
.glass-preview-backdrop {
    background:
        radial-gradient(circle at 25% 30%, #f87171, transparent 55%),
        radial-gradient(circle at 80% 25%, #60a5fa, transparent 55%),
        radial-gradient(circle at 55% 95%, #4ade80, transparent 55%), #64748b;
    filter: blur(6px);
}
</style>
