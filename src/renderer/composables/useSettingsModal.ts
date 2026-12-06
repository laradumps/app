import { ref, watch } from 'vue';
import { openSettings } from '@/composables/usePages';

export const settingsPanelRequest = ref<string | null>(null);

watch(settingsPanelRequest, (panel) => {
    if (!panel) return;
    openSettings(panel);
    settingsPanelRequest.value = null;
});
