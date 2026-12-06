import { ref } from 'vue';

const STORAGE_KEY = 'ld.sidebar_collapsed';

const readInitial = () => {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
};

export const sidebarCollapsed = ref(readInitial());

/** Reactive DOM target for teleporting the ProjectSwitcher into the Left Sidebar once mounted. */
export const sidebarProjectHost = ref<HTMLElement | null>(null);

export function toggleSidebarCollapsed() {
    sidebarCollapsed.value = !sidebarCollapsed.value;
    try {
        localStorage.setItem(STORAGE_KEY, sidebarCollapsed.value ? '1' : '0');
    } catch {}
}
