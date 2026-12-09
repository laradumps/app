<script setup lang="ts">
import { computed } from 'vue';
import { useSettingsStore } from '@ui/stores/settings';
import { openSettings } from '@/composables/usePages';
import { isBetaChannelActive } from '../../../shared/update-channel';

withDefaults(
    defineProps<{
        variant?: 'bar' | 'terminal' | 'inline';
    }>(),
    {
        variant: 'bar'
    }
);

const settingsStore = useSettingsStore();

const isBeta = computed(() => isBetaChannelActive(settingsStore.settings.version, settingsStore.settings.beta_channel));
</script>

<template>
    <span
        v-if="isBeta && variant === 'inline'"
        class="inline-flex items-center px-1.5 py-0.5 rounded text-[0.625rem] font-medium uppercase tracking-wide border border-warning/30 bg-warning/10 text-warning/90 select-none"
    >
        {{ $t('settings.beta_channel.badge') }}
    </span>
    <button
        v-else-if="isBeta && variant === 'terminal'"
        type="button"
        data-testid="beta-badge"
        class="inline-flex items-center px-1.5 py-0.5 rounded border border-[#3a2f14] bg-[#1e180a] text-[#e5c07b] hover:bg-[#2a210e] text-[0.625rem] font-medium uppercase tracking-wide transition-colors cursor-pointer"
        :title="`${$t('settings.beta_channel.title')} · ${$t('settings.restore_v4.action')}`"
        :aria-label="$t('settings.beta_channel.title')"
        @click.stop="openSettings('updates')"
    >
        {{ $t('settings.beta_channel.badge') }}
    </button>
    <button
        v-else-if="isBeta"
        type="button"
        data-testid="beta-badge"
        class="inline-flex items-center px-1.5 h-5 rounded text-[0.625rem] font-medium uppercase tracking-wide border border-warning/30 bg-warning/10 text-warning/85 hover:bg-warning/20 hover:text-warning transition-colors cursor-pointer shrink-0 [-webkit-app-region:no-drag]"
        :title="`${$t('settings.beta_channel.title')} · ${$t('settings.restore_v4.action')}`"
        :aria-label="$t('settings.beta_channel.title')"
        @click.stop="openSettings('updates')"
    >
        {{ $t('settings.beta_channel.badge') }}
    </button>
</template>
