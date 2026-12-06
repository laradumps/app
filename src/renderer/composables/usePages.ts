import { ref } from 'vue';

export const settingsPage = ref<string | null>(null);

export const pageOpen = () => settingsPage.value !== null;

let lastPanel = 'app';

export function openSettings(panel = lastPanel) {
    settingsPage.value = panel === 'cloud' ? 'app' : panel;
}

export function closePages() {
    if (settingsPage.value) lastPanel = settingsPage.value;
    settingsPage.value = null;
}
