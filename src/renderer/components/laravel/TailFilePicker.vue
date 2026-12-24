<script setup lang="ts">
import { computed } from 'vue';
import { ArrowPathIcon, CheckIcon, ChevronDownIcon, FolderOpenIcon } from '@heroicons/vue/24/outline';
import { useTailLogStore, DiscoveredLogFile } from '@/store/tail-log';
import { useCurrentProject } from '@ui/stores/current-project';

const tailLogStore = useTailLogStore();
const currentProjectStore = useCurrentProject();

const fileName = computed(() => tailLogStore.filePath.split(/[\\/]/).pop() || '');

const refreshFiles = () => tailLogStore.refreshFiles(currentProjectStore.projectInfo?.path);

const blurMenu = () => (document.activeElement as HTMLElement)?.blur();

const selectFile = (filePath: string) => {
    blurMenu();
    if (!filePath || filePath === tailLogStore.filePath) return;
    tailLogStore.setMeta({ filePath });
    window.ipcRenderer.send('tail-log:start', { filePath, projectPath: currentProjectStore.projectInfo?.path });
};

const shortDir = (file: DiscoveredLogFile) => {
    const home = currentProjectStore.projectInfo?.path ?? '';
    return home && file.dir.startsWith(home) ? file.dir.slice(home.length).replace(/^[\\/]/, '') || '.' : file.dir;
};

const pickFile = () => {
    window.ipcRenderer.send('tail-log:pick-file');
    blurMenu();
};
</script>

<template>
    <div class="dropdown dropdown-bottom dropdown-start inline-flex items-center shrink-0">
        <button
            tabindex="0"
            type="button"
            :aria-label="$t('tail_log.log_files')"
            :title="tailLogStore.filePath || $t('tail_log.log_files')"
            class="inline-flex items-center gap-1.5 h-6 max-w-36 px-2 rounded-ld-sm border border-base-content/12 bg-base-content/[0.02] font-mono text-ld-xs font-medium leading-none text-base-content/90 hover:bg-base-content/[0.06] cursor-pointer transition-colors"
            @click="refreshFiles()"
        >
            <span
                aria-hidden="true"
                class="size-1.5 rounded-full bg-success shrink-0"
            ></span>
            <span class="truncate">{{ fileName || 'laravel.log' }}</span>
            <ChevronDownIcon class="size-3 text-base-content/45 shrink-0" />
        </button>
        <div
            tabindex="0"
            role="menu"
            :aria-label="$t('tail_log.log_files')"
            class="dropdown-content mt-2 z-[200] w-72 max-h-[60vh] overflow-y-auto p-1.5 rounded-ld-lg border border-base-content/15 bg-base-300 shadow-2xl"
        >
            <div class="flex items-center justify-between px-2.5 pt-0.5 pb-1">
                <span class="text-ld-2xs font-semibold uppercase tracking-[0.06em] text-base-content/40">{{
                    $t('tail_log.log_files')
                }}</span>
                <button
                    type="button"
                    class="grid place-items-center size-5 rounded text-base-content/50 hover:bg-base-content/10 hover:text-base-content cursor-pointer"
                    :aria-label="$t('tail_log.rescan')"
                    @click.stop="refreshFiles()"
                >
                    <ArrowPathIcon
                        class="size-3"
                        :class="{ 'animate-spin': tailLogStore.loadingFiles }"
                    />
                </button>
            </div>
            <p
                v-if="!tailLogStore.loadingFiles && tailLogStore.availableFiles.length === 0"
                class="px-2.5 py-3 text-center text-xs text-base-content/45"
            >
                {{ $t('tail_log.no_log_files_found') }}
            </p>
            <button
                v-for="file in tailLogStore.availableFiles"
                :key="file.path"
                type="button"
                role="menuitemradio"
                :aria-checked="file.path === tailLogStore.filePath"
                :title="file.path"
                class="flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/90 hover:bg-base-content/8 cursor-pointer transition-colors"
                @click="selectFile(file.path)"
            >
                <span class="flex items-center gap-2 min-w-0">
                    <CheckIcon
                        class="size-3.5 text-primary shrink-0"
                        :class="{ invisible: file.path !== tailLogStore.filePath }"
                    />
                    <span class="truncate font-mono text-ld-xs">{{ file.name }}</span>
                </span>
                <span class="shrink-0 font-mono text-ld-2xs text-base-content/40">{{ shortDir(file) }}</span>
            </button>
            <div class="my-1.5 h-px bg-base-content/10"></div>
            <button
                type="button"
                role="menuitem"
                class="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-md text-xs text-base-content/85 hover:bg-base-content/8 hover:text-base-content cursor-pointer transition-colors"
                @click="pickFile()"
            >
                <FolderOpenIcon class="size-3.5 text-base-content/55 shrink-0" />
                <span>{{ $t('tail_log.choose_another_file') }}</span>
            </button>
        </div>
    </div>
</template>
